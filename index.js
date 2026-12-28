import makeWASocket, {
  useMultiFileAuthState,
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

// ---------- Estabilidad ----------
// Un error suelto de la librería (por ejemplo un "bad-request" de WhatsApp al pedir
// que reenvíen un mensaje) NO debe apagar el bot. Se avisa y se sigue.
process.on('unhandledRejection', (err) => {
  console.error('[aviso] error controlado:', err?.message || err)
})
process.on('uncaughtException', (err) => {
  console.error('[aviso] excepción controlada:', err?.message || err)
})

// Silencia el ruido de sesiones viejas de libsignal (Bad MAC, Failed to decrypt, etc.)
const NOISE =
  /^(Failed to decrypt message|Session error|Closing session|Closing open session|Removing old closed session|Decrypted message with closed session|Migrating session|Bad MAC)/
for (const k of ['log', 'info', 'warn', 'error']) {
  const original = console[k].bind(console)
  console[k] = (...args) => {
    if (typeof args[0] === 'string' && NOISE.test(args[0])) return
    original(...args)
  }
}

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const AUTH_DIR = 'baileys_auth_info'
const logger = pino({ level: 'silent' })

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

// ---------- Conexión ----------
async function start() {
  const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR)
  const { version } = await fetchLatestBaileysVersion()

  if (!state.creds.registered && !linkMode) await askLinkMode()

  const sock = makeWASocket({
    version,
    auth: state,
    logger,
    browser: Browsers.ubuntu('Chrome'),
    printQRInTerminal: false,
    markOnlineOnConnect: false
  })

  sock.ev.on('creds.update', saveCreds)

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
      const status = lastDisconnect?.error?.output?.statusCode
      if (status === DisconnectReason.loggedOut) {
        console.log(`Sesión cerrada. Borra la carpeta ${AUTH_DIR} y vuelve a vincular.`)
        process.exit(0)
      }
      console.log('Reconectando...')
      setTimeout(start, 2000)
    }
  })

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return
    for (const m of messages) {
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
const QUIET_COMMANDS = new Set(['menu', 'setname'])

async function handle(sock, m) {
  if (!m.message || m.key.remoteJid === 'status@broadcast') return
  const text = getText(m).trim()
  if (!text.startsWith(config.prefix)) return

  const [cmd, ...args] = text.slice(config.prefix.length).split(/\s+/)
  const plugin = plugins.get(cmd.toLowerCase())
  if (!plugin) return

  const jid = m.key.remoteJid
  const sender = m.key.fromMe
    ? (sock.user?.id || jid).replace(/:\d+@/, '@')
    : (m.key.participant || jid)
  const reply = (t) => sock.sendMessage(jid, { text: t }, { quoted: m })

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

start()
