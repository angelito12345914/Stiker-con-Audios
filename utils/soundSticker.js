// Envío nativo de "stickers con sonido" de WhatsApp usando Baileys 6.x
//
// Cómo viaja un sound sticker (formato que WhatsApp lanzó en dic-2026):
//   Message.audioStickerMessage (campo 134)
//     └─ FutureProofMessage.message (campo 1) = Message
//          └─ stickerMessage (campo 26) = StickerMessage normal
//               └─ audioMessage (campo 26) = AudioMessage (ogg/opus)
// Baileys no conoce esos campos, así que se agregan a mano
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

// Escribe bytes ya codificados dentro de un Writer de protobufjs (sin prefijo de longitud)
function writeRaw(writer, bytes) {
  writer._push(
    (val, buf, pos) => {
      for (let i = 0; i < val.length; i++) buf[pos + i] = val[i]
    },
    bytes.length,
    bytes
  )
}

// Campo 134 completo: FutureProof{ Message{ stickerMessage{ ...sticker, premium=0, audio } } }
export function buildSoundField(stickerMessage, audioBytes) {
  const stickerBytes = Buffer.from(proto.Message.StickerMessage.encode(stickerMessage).finish())
  const premium = Buffer.from([0xc0, 0x01, 0x00]) // campo 24 = 0
  const stickerWithAudio = Buffer.concat([stickerBytes, premium, lenField(26, audioBytes)])
  const inner = lenField(26, stickerWithAudio)
  const futureProof = lenField(1, inner)
  return lenField(134, futureProof)
}

// ---------- parche de proto.Message.encode ----------
// Importante: protobufjs llama a encode(msg, writer) también de forma ANIDADA
// (por ejemplo dentro de deviceSentMessage) y espera recibir de vuelta un Writer,
// porque después llama a .ldelim() sobre él. Por eso se devuelve siempre el Writer.
function install() {
  if (installed) return
  installed = true
  const originalEncode = proto.Message.encode.bind(proto.Message)

  proto.Message.encode = function (msg, writer) {
    const sha = msg?.stickerMessage?.fileSha256
    if (sha && registry.size) {
      const audio = registry.get(Buffer.from(sha).toString('hex'))
      if (audio) {
        // 1) el mensaje original SIN stickerMessage (conserva messageContextInfo, etc.)
        const rest = Object.assign(Object.create(Object.getPrototypeOf(msg)), msg, {
          stickerMessage: null
        })
        const w = originalEncode(rest, writer)
        // 2) se agrega el campo 134 con el sticker + audio
        writeRaw(w, buildSoundField(msg.stickerMessage, audio))
        return w
      }
    }
    return originalEncode(msg, writer)
  }
}

/**
 * Envía un sticker (webp) con sonido (ogg/opus) como UN solo mensaje.
 * Si falla, lanza el error (y limpia el registro para que el envío normal no se vea afectado).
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

  try {
    return await sock.sendMessage(jid, { sticker }, { quoted })
  } catch (e) {
    registry.delete(key) // que el reenvío "separado" use el sticker normal
    throw e
  }
}
