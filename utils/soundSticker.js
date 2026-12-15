// Envío nativo de "stickers con sonido" de WhatsApp usando Baileys 6.x
//
// Cómo viaja un sound sticker (formato que WhatsApp lanzó en dic-2026):
//   Message.audioStickerMessage (campo 134)
//     └─ FutureProofMessage.message (campo 1) = Message
//          └─ stickerMessage (campo 26) = StickerMessage normal
//               └─ audioMessage (campo 26) = AudioMessage (ogg/opus)
// Baileys no conoce esos campos, así que se arma el mensaje a mano
// solo para los stickers que registramos aquí. El resto de mensajes no se toca.

import crypto from 'node:crypto'
import { proto, prepareWAMessageMedia } from '@whiskeysockets/baileys'

const registry = new Map() // sha256(sticker) -> bytes del AudioMessage
const MAX_ENTRIES = 200
let installed = false

// ---------- helpers de protobuf ----------
function varint(n) {
  const out = []
  while (n > 127) {
    out.push((n & 127) | 128)
    n >>>= 7
  }
  out.push(n)
  return Buffer.from(out)
}

// campo de tipo "longitud + bytes" (wire type 2)
function lenField(fieldNumber, payload) {
  return Buffer.concat([varint((fieldNumber << 3) | 2), varint(payload.length), payload])
}

export function buildSoundStickerBytes(msg, audioBytes, originalEncode) {
  // 1) el mensaje original SIN stickerMessage (conserva messageContextInfo, etc.)
  const rest = Object.assign(Object.create(Object.getPrototypeOf(msg)), msg, {
    stickerMessage: null
  })
  const restBytes = Buffer.from(originalEncode(rest).finish())

  // 2) el StickerMessage + premium(24)=0 + audioMessage(26)
  const stickerBytes = Buffer.from(proto.Message.StickerMessage.encode(msg.stickerMessage).finish())
  const premium = Buffer.from([0xc0, 0x01, 0x00]) // campo 24 = 0
  const stickerWithAudio = Buffer.concat([stickerBytes, premium, lenField(26, audioBytes)])

  // 3) Message{ stickerMessage(26) } -> FutureProof{ message(1) } -> campo 134
  const inner = lenField(26, stickerWithAudio)
  const futureProof = lenField(1, inner)
  return Buffer.concat([restBytes, lenField(134, futureProof)])
}

// ---------- parche de proto.Message.encode ----------
function install() {
  if (installed) return
  installed = true
  const originalEncode = proto.Message.encode.bind(proto.Message)

  proto.Message.encode = function (msg, writer) {
    const sha = msg?.stickerMessage?.fileSha256
    if (sha && registry.size) {
      const audio = registry.get(Buffer.from(sha).toString('hex'))
      if (audio) {
        return { finish: () => buildSoundStickerBytes(msg, audio, originalEncode) }
      }
    }
    return originalEncode(msg, writer)
  }
}

/**
 * Envía un sticker (webp) con sonido (ogg/opus) como UN solo mensaje.
 * @param {object} sock    conexión de Baileys
 * @param {string} jid     chat destino
 * @param {Buffer} sticker WebP (animado o estático) ya con EXIF
 * @param {Buffer} audio   Ogg/Opus
 * @param {number} seconds duración del audio en segundos
 * @param {object} quoted  mensaje al que se responde
 */
export async function sendSoundSticker(sock, jid, sticker, audio, seconds, quoted) {
  install()

  const media = await prepareWAMessageMedia(
    {
      audio,
      mimetype: 'audio/ogg; codecs=opus', // con "audio/ogg" a secas NO suena
      ptt: false,
      seconds: Math.max(1, Math.round(seconds))
    },
    { upload: sock.waUploadToServer }
  )
  const audioBytes = Buffer.from(proto.Message.AudioMessage.encode(media.audioMessage).finish())

  const key = crypto.createHash('sha256').update(sticker).digest('hex')
  registry.set(key, audioBytes)
  if (registry.size > MAX_ENTRIES) registry.delete(registry.keys().next().value)

  return sock.sendMessage(jid, { sticker }, { quoted })
}
