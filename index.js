import './utils/env.js' // carga .env (clave de la IA) antes que nada
import makeWASocket, {
  makeCacheableSignalKeyStore,
  DisconnectReason,
  fetchLatestBaileysVersion,
  Browsers
} from '@whiskeysockets/baileys'
import pino from 'pino'
import readline from 'node:readline/promises'
import { readdir } from 'node:fs/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import path from 'node:path'
import config from './config/config.js'
import { getText } from './utils/media.js'
import { getSettings, setSetting } from './utils/settings.js'
import { hasAccess } from './utils/perms.js'
import { isMutedSender } from './utils/muted.js'
import { useAtomicAuthState } from './utils/authState.js'
import { acquireLock } from './utils/lock.js'
import { AUTH_DIR, clearSignalSessions, makeFloodDetector } from './utils/heal.js'
import { autoReply } from './utils/brain.js'

// ---------- Estabilidad ----------
// Un error suelto de la librería (por ejemplo un "bad-request" de WhatsApp al pedir
// que reenvíen un mensaje) NO debe apagar el bot. Se avisa y se sigue.
process.on('unhandledRejection', (err) => {
  // "bad-request" aparece cuando WhatsApp rechaza reenviar un mensaje viejo que no se pudo
  // descifrar. Es inofensivo, así que no se muestra. Cualquier otro error sí se avisa.
  if (err?.message === 'bad-request') return
  console.error('[aviso] error controlado:', err?.message || err)
})
process.on('uncaughtException', (err) => {
  console.error('[aviso] excepción controlada:', err?.message || err)
})

// Diagnóstico: BOT_DEBUG=1 bash start.sh  -> no oculta avisos y muestra cada mensaje que llega
const DEBUG = process.env.BOT_DEBUG === '1'
// Silencia el ruido de sesiones viejas de libsignal (Bad MAC, Failed to decrypt, etc.)
const NOISE =
  /^(Failed to decrypt message|Session error|Closing session|Closing open session|Removing old closed session|Decrypted message with closed session|Migrating session|Bad MAC)/

// Si llegan MUCHOS errores de descifrado seguidos, la sesión de cifrado está desincronizada.
// El bot la repara solo (sin perder la vinculación) y se reinicia. Máximo una vez cada 30 minutos.
const floodHit = makeFloodDetector({ limit: 12, windowMs: 60_000, onFlood: () => healSession() })
for (const k of ['log', 'info', 'warn', 'error']) {
  const original = console[k].bind(console)
  console[k] = (...args) => {
    if (typeof args[0] === 'string') {
      if (/^Failed to decrypt message/.test(args[0])) floodHit()
      if (!DEBUG && NOISE.test(args[0])) return
    }
    original(...args)
  }
}

async function healSession() {
  const last = (await getSettings()).lastHeal || 0
  if (Date.now() - last < 30 * 60_000) return // ya se reparó hace poco: no se repite en bucle
  await setSetting('lastHeal', Date.now())
  console.log('[sesión] Demasiados errores de descifrado: reparando la sesión (sin volver a vincular)...')
  const n = await clearSignalSessions(AUTH_DIR)
  console.log(`[sesión] ${n} archivos de cifrado limpiados. Reiniciando...`)
  process.exit(1) // start.sh lo vuelve a encender
}

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const logger = pino({ level: 'silent' })

// Una sola copia del bot: si quedó otra abierta, se cierra
await acquireLock(path.join(__dirname, 'data'))

// ---------- Cargar plugins ----------
const plugins = new Map()
for (const file of await readdir(path.join(__dirname, 'plugins'))) {
  if (!file.endsWith('.js')) continue
  const mod = await import(pathToFileURL(path.join(__dirname, 'plugins', file)).href)
  const pl = mod.default
  plugins.set(pl.name, pl)
  for (const alias of pl.aliases || []) plugins.set(alias, pl)
}
console.log(`Plugins cargados: ${[...new Set(plugins.values())].map((p) => p.name).join(', ')}`)

// ---------- Vincular ----------
let linkMode = null // 'code' | 'qr'
let phoneNumber = null

async function askLinkMode() {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
  console.log('\n¿Cómo quieres vincular el bot?\n  1) Con código\n  2) Con QR')
  const op = (await rl.question('> ')).trim()
  if (op === '1') {
    console.log('\nNúmero con código de país, sin espacios ni +. Ej: 18091234567')
    phoneNumber = (await rl.question('> ')).replace(/\D/g, '')
    linkMode = 'code'
  } else {
    linkMode = 'qr'
  }
  rl.close()
}

const seen = new Set() // ids de mensajes ya procesados

// Memoria de mensajes enviados. Cuando un teléfono no puede abrir un mensaje del bot
// ("Esperando mensaje..."), WhatsApp pide que se reenvíe, y para eso hay que tenerlo guardado.
const sent = new Map()
function remember(id, message) {
  if (!id || !message) return
  sent.set(id, message)
  if (sent.size > 1000) sent.delete(sent.keys().next().value)
}

// ---------- Conexión ----------
let activeSock = null // el único socket vivo
let saveActiveCreds = null
let reconnectTimer = null

async function start() {
  // Si quedaba un socket anterior, se cierra antes de abrir el nuevo (nunca dos a la vez)
  if (activeSock) {
    try {
      activeSock.ev.removeAllListeners()
      activeSock.end(undefined)
    } catch {}
    activeSock = null
  }

  const { state, saveCreds } = await useAtomicAuthState(AUTH_DIR)
  saveActiveCreds = saveCreds
  const { version } = await fetchLatestBaileysVersion()

  if (!state.creds.registered && !linkMode) await askLinkMode()

  const sock = makeWASocket({
    version,
    auth: {
      creds: state.creds,
      keys: makeCacheableSignalKeyStore(state.keys, logger)
    },
    logger,
    getMessage: async (key) => sent.get(key.id),
    browser: Browsers.ubuntu('Chrome'),
    printQRInTerminal: false,
    markOnlineOnConnect: false
  })

  activeSock = sock
  sock.ev.on('creds.update', saveCreds)

  // Todo lo que el bot envía se guarda para poder reenviarlo si hace falta
  const originalSend = sock.sendMessage.bind(sock)
  sock.sendMessage = async (...args) => {
    const result = await originalSend(...args)
    remember(result?.key?.id, result?.message)
    return result
  }

  if (!state.creds.registered && linkMode === 'code') {
    setTimeout(async () => {
      try {
        const code = await sock.requestPairingCode(phoneNumber)
        console.log(`\nTu código: ${code?.match(/.{1,4}/g)?.join('-') ?? code}`)
        console.log('WhatsApp > Dispositivos vinculados > Vincular con número de teléfono\n')
      } catch (e) {
        console.log('No se pudo generar el código:', e.message)
      }
    }, 3000)
  }

  sock.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {
    if (qr && linkMode === 'qr') {
      console.log('\nEscanea este QR (si no se ve bien, usa la opción de código):\n')
      printQR(qr)
    }
    if (connection === 'open') console.log('✅ Bot conectado')
    if (connection === 'close') {
      if (sock !== activeSock) return // evento de un socket viejo
      const status = lastDisconnect?.error?.output?.statusCode
      if (status === DisconnectReason.loggedOut) {
        console.log(`Sesión cerrada. Borra la carpeta ${AUTH_DIR} y vuelve a vincular.`)
        process.exit(0)
      }
      if (status === DisconnectReason.connectionReplaced) {
        console.log('⚠️ Esta sesión se abrió en OTRO lugar (otra pestaña de Termux u otro equipo).')
        console.log('   Cierra la otra copia del bot y vuelve a iniciar solo una.')
        process.exit(0)
      }
      console.log(`Reconectando... (motivo: ${status ?? 'desconocido'})`)
      clearTimeout(reconnectTimer)
      reconnectTimer = setTimeout(start, 2000)
    }
  })

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    for (const m of messages) {
      if (m.key.fromMe) remember(m.key.id, m.message)
      if (DEBUG) {
        const what =
          getText(m).slice(0, 60) ||
          Object.keys(m.message || {})[0] ||
          '(vacío: no se pudo descifrar)'
        console.log(`📩 [${type}] ${m.key.fromMe ? '(yo) ' : ''}${m.key.remoteJid} → ${what}`)
      }
      // Normalmente llegan como "notify"; los "append" solo se aceptan si son recientes
      if (type !== 'notify') {
        const age = Date.now() / 1000 - Number(m.messageTimestamp || 0)
        if (type !== 'append' || age > 30) continue
      }
      // Evita procesar dos veces el mismo mensaje
      const id = m.key.id
      if (id) {
        if (seen.has(id)) continue
        seen.add(id)
        if (seen.size > 500) seen.delete(seen.values().next().value)
      }
      try {
        await handle(sock, m)
      } catch (e) {
        console.error('Error:', e.message)
      }
    }
  })
}

// ---------- Manejo de comandos ----------
// Comandos rápidos que no necesitan reacción
const QUIET_COMMANDS = new Set(['menu', 'setname', 'ia', 'resetsesion'])

async function handle(sock, m) {
  if (!m.message || m.key.remoteJid === 'status@broadcast') return
  // Silenciados: en grupos, sus mensajes se borran (el bot debe ser admin)
  if (m.key.remoteJid?.endsWith('@g.us') && !m.key.fromMe && m.key.participant) {
    if (await isMutedSender(sock, m.key.remoteJid, m.key.participant)) {
      await sock.sendMessage(m.key.remoteJid, { delete: m.key }).catch(() => {})
      return
    }
  }

  const text = getText(m).trim()
  if (!text.startsWith(config.prefix)) {
    await autoReply(sock, m, text) // "mini cerebro" en modo automático (#ia on)
    return
  }

  const [cmd, ...args] = text.slice(config.prefix.length).split(/\s+/)
  const plugin = plugins.get(cmd.toLowerCase())
  if (!plugin) return

  const jid = m.key.remoteJid
  const sender = m.key.fromMe
    ? (sock.user?.id || jid).replace(/:\d+@/, '@')
    : (m.key.participant || jid)
  const reply = (t) => sock.sendMessage(jid, { text: t }, { quoted: m })

  // Control de acceso: 'all' (cualquiera) | 'admins' (dueño + admins) | 'owner' (solo el dueño)
  const mode = (await getSettings()).access ?? config.access ?? 'all'
  if (mode !== 'all' && !(await hasAccess(sock, m, jid, sender, mode))) {
    console.log(`[acceso] "${plugin.name}" ignorado de ${sender} (modo ${mode})`)
    return
  }

  // Reacción al mensaje: ⏳ mientras trabaja, ✅ al terminar, ❌ si falla
  const quiet = QUIET_COMMANDS.has(plugin.name)
  const react = (emoji) =>
    quiet ? null : sock.sendMessage(jid, { react: { text: emoji, key: m.key } }).catch(() => {})

  try {
    await react('⏳')
    await plugin.run({ sock, m, jid, sender, args, text, reply, plugins })
    await react('✅')
  } catch (e) {
    console.error(`[${plugin.name}]`, e.message)
    await react('❌')
    await reply('⚠️ Ocurrió un error: ' + e.message.split('\n')[0])
  }
}

// QR simple en terminal (usa la librería qrcode-terminal si está instalada)
async function printQR(qr) {
  try {
    const qrt = (await import('qrcode-terminal')).default
    qrt.generate(qr, { small: true })
  } catch {
    console.log('Falta qrcode-terminal. Ejecuta: npm i qrcode-terminal\nO vincula con código.')
  }
}

// ---------- Apagado limpio ----------
// Al cerrar con Ctrl+C (o si Android pide cerrar Termux), se guarda la sesión antes de salir
let closing = false
async function shutdown(signal) {
  if (closing) return
  closing = true
  console.log(`\nGuardando sesión y cerrando (${signal})...`)
  try {
    await Promise.race([saveActiveCreds?.(), new Promise((r) => setTimeout(r, 2500))])
  } catch {}
  process.exit(signal === 'SIGINT' ? 130 : 0)
}
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => shutdown(sig))

start()
