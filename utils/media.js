import { spawn } from 'node:child_process'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import pino from 'pino'
import {
  downloadMediaMessage,
  normalizeMessageContent
} from '@whiskeysockets/baileys'
import pkg from 'node-webpmux'
import config from '../config/config.js'

const { Image } = pkg
const logger = pino({ level: 'silent' })

// ---------- Mensajes ----------

export function getText(m) {
  const c = normalizeMessageContent(m.message) || {}
  return (
    c.conversation ||
    c.extendedTextMessage?.text ||
    c.imageMessage?.caption ||
    c.videoMessage?.caption ||
    ''
  )
}

// Devuelve { type, message } del medio en el mensaje o en el mensaje citado
export function findMedia(m) {
  const wanted = ['imageMessage', 'videoMessage', 'stickerMessage', 'audioMessage']
  const content = normalizeMessageContent(m.message) || {}

  const own = wanted.find((t) => content[t])
  if (own) return { type: own, message: m }

  const type = Object.keys(content)[0]
  const quotedRaw = content[type]?.contextInfo?.quotedMessage
  const quoted = normalizeMessageContent(quotedRaw)
  const q = quoted && wanted.find((t) => quoted[t])
  if (q) return { type: q, message: { key: m.key, message: quoted } }

  return null
}

export async function download(sock, message) {
  return downloadMediaMessage(
    message,
    'buffer',
    {},
    { logger, reuploadRequest: sock.updateMediaMessage }
  )
}

// ---------- ffmpeg ----------

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args)
    let err = ''
    p.stderr.on('data', (d) => (err += d))
    p.on('error', () => reject(new Error('No se encontró ffmpeg. Instálalo y vuelve a intentar.')))
    p.on('close', (code) =>
      code === 0 ? resolve() : reject(new Error('ffmpeg falló:\n' + err.slice(-500)))
    )
  })
}

async function withTemp(inputBuffer, inExt, outExt, buildArgs, inputArgs = []) {
  const id = crypto.randomBytes(6).toString('hex')
  const inp = path.join(os.tmpdir(), `${id}.${inExt}`)
  const out = path.join(os.tmpdir(), `${id}.${outExt}`)
  await fs.writeFile(inp, inputBuffer)
  try {
    await run('ffmpeg', ['-y', ...inputArgs, '-i', inp, ...buildArgs, out])
    return await fs.readFile(out)
  } finally {
    fs.unlink(inp).catch(() => {})
    fs.unlink(out).catch(() => {})
  }
}

const SQUARE =
  'scale=512:512:force_original_aspect_ratio=decrease,' +
  'pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000,format=rgba'

// ---------- Texto sobre stickers ----------

const FONT_CANDIDATES = [
  'C:/Windows/Fonts/impact.ttf',
  'C:/Windows/Fonts/arialbd.ttf',
  '/system/fonts/Roboto-Bold.ttf',
  '/system/fonts/Roboto-Regular.ttf',
  '/system/fonts/RobotoStatic-Regular.ttf',
  '/system/fonts/DroidSans-Bold.ttf',
  '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
  '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf'
]

let cachedFont
async function findFont() {
  if (cachedFont !== undefined) return cachedFont
  const list = [config.fontPath, ...FONT_CANDIDATES].filter(Boolean)
  for (const f of list) {
    try {
      await fs.access(f)
      return (cachedFont = f)
    } catch {}
  }
  return (cachedFont = null) // ffmpeg intentará usar la fuente por defecto del sistema
}

// Parte el texto en líneas cortas para que quepa en 512px
function wrapText(text, max = 16) {
  const words = text.replace(/\s+/g, ' ').trim().split(' ')
  const lines = []
  let line = ''
  for (const w of words) {
    if ((line + ' ' + w).trim().length > max && line) {
      lines.push(line)
      line = w
    } else {
      line = (line + ' ' + w).trim()
    }
  }
  if (line) lines.push(line)
  return lines.slice(0, 5).join('\n')
}

const escFilterPath = (p) => p.replace(/\\/g, '/').replace(/:/g, '\\:')

// Devuelve { filter, cleanup } con el drawtext listo
async function textFilter(text) {
  const id = crypto.randomBytes(6).toString('hex')
  const txtFile = path.join(os.tmpdir(), `${id}.txt`)
  await fs.writeFile(txtFile, wrapText(text), 'utf8')
  const font = await findFont()
  const parts = [
    font ? `fontfile='${escFilterPath(font)}'` : null,
    `textfile='${escFilterPath(txtFile)}'`,
    'fontcolor=white',
    'fontsize=46',
    'borderw=3',
    'bordercolor=black',
    'line_spacing=4',
    'x=(w-text_w)/2',
    'y=h-text_h-24'
  ].filter(Boolean)
  return {
    filter: 'drawtext=' + parts.join(':'),
    cleanup: () => fs.unlink(txtFile).catch(() => {})
  }
}

export async function imageToWebp(buffer, text = '') {
  const t = text ? await textFilter(text) : null
  try {
    return await withTemp(buffer, 'img', 'webp', [
      '-vf', t ? `${SQUARE},${t.filter}` : SQUARE,
      '-c:v', 'libwebp', '-lossless', '0', '-q:v', '70', '-frames:v', '1'
    ])
  } finally {
    t?.cleanup()
  }
}

const MAX_STICKER_BYTES = 500 * 1024 // objetivo
const HARD_LIMIT_BYTES = 1024 * 1024 // WhatsApp rechaza más que esto

// Si el sticker animado pesa demasiado, se reintenta con menos calidad, fps y duración.
// "-t" va ANTES de -i para que ffmpeg ni siquiera lea el resto del video (más rápido).
export async function videoToWebp(buffer, text = '', maxSeconds = config.maxVideoSeconds) {
  const t = text ? await textFilter(text) : null
  const attempts = [
    { q: 40, fps: 12, t: maxSeconds, cl: 3 },
    { q: 28, fps: 10, t: maxSeconds, cl: 4 },
    { q: 18, fps: 8, t: Math.min(maxSeconds, 6), cl: 4 },
    { q: 8, fps: 6, t: Math.min(maxSeconds, 4), cl: 4 }
  ]
  try {
    let out
    for (const { q, fps, t: dur, cl } of attempts) {
      out = await withTemp(
        buffer, 'vid', 'webp',
        [
          '-vf', `fps=${fps},${SQUARE}${t ? ',' + t.filter : ''}`,
          '-c:v', 'libwebp', '-q:v', String(q), '-compression_level', String(cl),
          '-loop', '0', '-an', '-vsync', '0'
        ],
        ['-t', String(dur)]
      )
      if (out.length <= MAX_STICKER_BYTES) return out
    }
    if (out.length > HARD_LIMIT_BYTES) {
      throw new Error('El video es muy pesado para un sticker. Prueba con uno más corto o más simple.')
    }
    return out
  } finally {
    t?.cleanup()
  }
}

export function webpToPng(buffer) {
  return withTemp(buffer, 'webp', 'png', ['-frames:v', '1'])
}

// ---------- Audio ----------

// Extrae el audio (de un video o un audio) a MP3
export function toMp3(buffer) {
  return withTemp(buffer, 'bin', 'mp3', ['-vn', '-c:a', 'libmp3lame', '-q:a', '3'])
}

// Nota de voz de WhatsApp: ogg/opus mono
export function toVoiceNote(buffer) {
  return withTemp(buffer, 'bin', 'ogg', [
    '-vn', '-c:a', 'libopus', '-b:a', '48k', '-ar', '48000', '-ac', '1',
    '-application', 'voip'
  ])
}

// atempo solo acepta 0.5–2.0 por filtro, así que se encadena
export function atempoChain(factor) {
  const out = []
  let f = factor
  while (f > 2) { out.push('atempo=2.0'); f /= 2 }
  while (f < 0.5) { out.push('atempo=0.5'); f /= 0.5 }
  out.push(`atempo=${f.toFixed(4)}`)
  return out.join(',')
}

export function changeSpeed(buffer, factor) {
  return withTemp(buffer, 'bin', 'mp3', [
    '-vn', '-filter:a', atempoChain(factor), '-c:a', 'libmp3lame', '-q:a', '3'
  ])
}

export const VOICE_EFFECTS = {
  ardilla: 'aresample=44100,asetrate=44100*1.5,aresample=44100,atempo=0.6667',
  grave: 'aresample=44100,asetrate=44100*0.75,aresample=44100,atempo=1.3333',
  eco: 'aecho=0.8:0.88:60|120:0.4|0.3',
  robot: 'aresample=44100,asetrate=44100*0.9,aresample=44100,atempo=1.1111,aecho=0.8:0.88:6:0.5',
  rapido: atempoChain(1.5),
  lento: atempoChain(0.75)
}

export function applyVoice(buffer, effect) {
  return withTemp(buffer, 'bin', 'mp3', [
    '-vn', '-filter:a', VOICE_EFFECTS[effect], '-c:a', 'libmp3lame', '-q:a', '3'
  ])
}

// ---------- Sound stickers ----------

// Duración en segundos (usa ffprobe, que viene con ffmpeg). null si no se puede saber.
export async function probeDuration(buffer) {
  const file = path.join(os.tmpdir(), `${crypto.randomBytes(6).toString('hex')}.bin`)
  await fs.writeFile(file, buffer)
  try {
    const out = await new Promise((resolve, reject) => {
      const p = spawn('ffprobe', [
        '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file
      ])
      let data = ''
      p.stdout.on('data', (d) => (data += d))
      p.on('error', reject)
      p.on('close', () => resolve(data.trim()))
    })
    const n = parseFloat(out)
    return Number.isFinite(n) ? n : null
  } catch {
    return null
  } finally {
    fs.unlink(file).catch(() => {})
  }
}

// Audio en ogg/opus (el formato que usa WhatsApp para el sonido del sticker)
export function toSoundOgg(buffer, seconds) {
  return withTemp(
    buffer, 'bin', 'ogg',
    ['-vn', '-c:a', 'libopus', '-b:a', '32k', '-ar', '48000', '-ac', '1', '-application', 'voip'],
    ['-t', String(seconds)]
  )
}

// ---------- Metadatos del sticker (nombre del paquete y autor) ----------

export async function addExif(webpBuffer, packName = config.packName, author = config.author) {
  const json = {
    'sticker-pack-id': crypto.randomBytes(16).toString('hex'),
    'sticker-pack-name': packName,
    'sticker-pack-publisher': author,
    emojis: ['😀']
  }
  const header = Buffer.from([
    0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57,
    0x07, 0x00, 0x00, 0x00, 0x00, 0x00, 0x16, 0x00, 0x00, 0x00
  ])
  const body = Buffer.from(JSON.stringify(json), 'utf8')
  const exif = Buffer.concat([header, body])
  exif.writeUIntLE(body.length, 14, 4)

  const img = new Image()
  await img.load(webpBuffer)
  img.exif = exif
  return img.save(null)
}
