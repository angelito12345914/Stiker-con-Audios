import config from '../config/config.js'
import {
  findMedia, download, videoToWebp, addExif, probeDuration, toSoundOgg, toVoiceNote
} from '../utils/media.js'
import { sendSoundSticker } from '../utils/soundSticker.js'
import { resolveNames } from '../utils/store.js'

export default {
  name: 's+a',
  aliases: ['sa', 'sticker+audio'],
  help: 'Video a sticker CON sonido. Con texto: #s+a "hola"',
  async run({ sock, m, jid, args, sender, reply }) {
    const media = findMedia(m)
    if (!media || media.type !== 'videoMessage') {
      return reply(
        `Manda un video con *${config.prefix}s+a*, o responde a uno con ese comando.\n` +
        `Con texto: *${config.prefix}s+a "tu texto"*`
      )
    }

    const text = args.join(' ').replace(/["“”]/g, '').trim().slice(0, 80)
    const buffer = await download(sock, media.message)

    const limit = config.soundStickerSeconds || 6
    const real = await probeDuration(buffer)
    const seconds = Math.min(real || limit, limit)

    // El sticker y el audio se preparan al mismo tiempo (más rápido)
    const [webp, audio] = await Promise.all([
      videoToWebp(buffer, text, seconds),
      toSoundOgg(buffer, seconds).catch(() => null)
    ])
    if (!audio) {
      return reply('Ese video no tiene audio. Usa *' + config.prefix + 's* para un sticker normal.')
    }

    const { packName, author } = await resolveNames(m, sender, sock)
    const sticker = await addExif(webp, packName, author)

    // Modo "separate": sticker normal + nota de voz (por si el nativo falla)
    const sendSeparate = async () => {
      await sock.sendMessage(jid, { sticker }, { quoted: m })
      const ptt = await toVoiceNote(buffer)
      await sock.sendMessage(jid, { audio: ptt, mimetype: 'audio/ogg; codecs=opus', ptt: true }, { quoted: m })
    }

    if (config.soundStickerMode === 'separate') return sendSeparate()

    try {
      await sendSoundSticker(sock, jid, sticker, audio, seconds, m)
    } catch (e) {
      console.error('[s+a] falló el envío nativo, mando por separado:', e.message)
      await sendSeparate()
    }
  }
}
