// "Mini cerebro" del bot.
//  - Con ANTHROPIC_API_KEY (en el archivo .env): responde con Claude, con memoria corta por chat.
//  - Sin clave: busca en Wikipedia (gratis).
import config from '../config/config.js'
import { getSettings } from './settings.js'
import { getContextInfo } from './media.js'
import { hasAccess } from './perms.js'

const UA = 'StikeritoBot/1.0 (bot de WhatsApp)'
const clean = (j = '') => j.replace(/:\d+@/, '@')

const histories = new Map() // chat -> últimos mensajes
const lastAsk = new Map() // persona -> momento de la última pregunta
const daily = new Map() // "persona|fecha" -> cantidad

export const hasKey = () => Boolean(process.env.ANTHROPIC_API_KEY)
export const modeName = () => (hasKey() ? `Claude (${config.aiModel || 'claude-haiku-5-5'})` : 'Wikipedia (gratis)')
export const resetHistory = (jid) => histories.delete(jid)

function systemPrompt() {
  return (
    `Eres ${config.packName || 'Stikerito'}, un asistente dentro de WhatsApp. ` +
    `Responde SIEMPRE en el idioma del usuario (por defecto español), de forma clara, amable y breve ` +
    `(máximo unas 6 líneas). Usa texto simple, sin tablas ni encabezados. ` +
    `Si no estás seguro o no tienes información reciente, dilo en vez de inventar.`
  )
}

async function askClaude(jid, question) {
  const messages = [...(histories.get(jid) || []), { role: 'user', content: question }]
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': process.env.ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01'
    },
    body: JSON.stringify({
      model: config.aiModel || 'claude-haiku-5-5',
      max_tokens: 500,
      system: systemPrompt(),
      messages
    }),
    signal: AbortSignal.timeout(30_000)
  })
  if (!res.ok) {
    const body = (await res.text()).slice(0, 200)
    if (res.status === 401) throw new Error('La clave de la IA no es válida. Revisa el archivo .env')
    if (res.status === 429) throw new Error('La IA está muy ocupada, intenta en un momento.')
    throw new Error(`La IA respondió con error ${res.status}. ${body}`)
  }
  const data = await res.json()
  const text = (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim()
  if (!text) throw new Error('La IA no devolvió respuesta.')
  histories.set(jid, [...messages, { role: 'assistant', content: text }].slice(-8))
  return text
}

async function getJson(url) {
  const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15_000) })
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  return r.json()
}

async function askWikipedia(question) {
  const q = question.replace(/[¿?¡!]/g, ' ').replace(/\s+/g, ' ').trim()
  const found = await getJson(
    `https://es.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&srlimit=1&format=json`
  )
  const title = found?.query?.search?.[0]?.title
  if (!title) return null
  const sum = await getJson(`https://es.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`)
  if (!sum?.extract) return null
  const extract = sum.extract.length > 700 ? sum.extract.slice(0, 700).replace(/\s\S*$/, '') + '…' : sum.extract
  return `📚 *${sum.title}*\n${extract}\n${sum.content_urls?.desktop?.page || ''}`.trim()
}

// Pregunta con límites: 1 cada 4 segundos y un máximo diario por persona
export async function ask(jid, sender, question) {
  const now = Date.now()
  if (now - (lastAsk.get(sender) || 0) < 4000) throw new Error('Espera unos segundos entre preguntas.')
  const key = `${sender}|${new Date().toISOString().slice(0, 10)}`
  const used = daily.get(key) || 0
  if (used >= (config.aiDailyLimit ?? 40)) throw new Error('Llegaste al límite de preguntas de hoy. Mañana sigues.')
  lastAsk.set(sender, now)
  daily.set(key, used + 1)

  if (hasKey()) return askClaude(jid, question)

  const wiki = await askWikipedia(question)
  return (
    wiki ||
    'No encontré nada sobre eso en Wikipedia. 🤔\n' +
    '_Para respuestas más inteligentes, el dueño puede activar la IA con una clave en el archivo .env_'
  )
}

export async function respond(sock, m, jid, sender, question) {
  await sock.sendPresenceUpdate('composing', jid).catch(() => {})
  try {
    const answer = await ask(jid, sender, question)
    await sock.sendMessage(jid, { text: answer }, { quoted: m })
  } finally {
    await sock.sendPresenceUpdate('paused', jid).catch(() => {})
  }
}

function isReplyToBot(sock, m) {
  const p = getContextInfo(m).participant
  if (!p) return false
  return [sock.user?.id, sock.user?.lid].filter(Boolean).map(clean).includes(clean(p))
}

// Modo automático (#ia on): en privado responde a todo; en grupos solo si responden a un mensaje del bot
export async function autoReply(sock, m, text) {
  if (m.key.fromMe || !text || text.length > 500) return
  const jid = m.key.remoteJid
  const settings = await getSettings()
  if (!settings.autoai?.[jid]) return
  if (jid.endsWith('@g.us') && !isReplyToBot(sock, m)) return

  const sender = m.key.participant || jid
  const mode = settings.access ?? config.access ?? 'all'
  if (mode !== 'all' && !(await hasAccess(sock, m, jid, sender, mode))) return

  try {
    await respond(sock, m, jid, sender, text)
  } catch (e) {
    console.error('[ia]', e.message) // en modo automático no se llena el chat de errores
  }
}
