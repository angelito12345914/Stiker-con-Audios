import config from '../config/config.js'
import { findMedia, download, applyVoice } from '../utils/media.js'
import { EFFECTS, effectsList } from '../utils/effects.js'

export default {
  name: 'voz',
  aliases: ['voice', 'efecto', 'efectos'],
  help: 'Efectos de voz (responde a un audio): #voz ardilla, mono, delfin... (#voz para ver todos)',
  async run({ sock, m, jid, args, reply }) {
    const effect = (args[0] || '').toLowerCase()
    const media = findMedia(m)

    if (!effect || !EFFECTS[effect]) {
      return reply(
        `🎙️ *Efectos de voz*\nResponde a un audio con *${config.prefix}voz <efecto>*\n\n` +
        effectsList() +
        (effect ? `\n\n❌ "${effect}" no existe.` : '')
      )
    }
    if (!media || !['videoMessage', 'audioMessage'].includes(media.type)) {
      return reply(`Responde a un audio o nota de voz con *${config.prefix}voz ${effect}*`)
    }

    const buffer = await download(sock, media.message)
    const audio = await applyVoice(buffer, effect)
    // Se envía como nota de voz
    await sock.sendMessage(
      jid,
      { audio, mimetype: 'audio/ogg; codecs=opus', ptt: true },
      { quoted: m }
    )
  }
}
