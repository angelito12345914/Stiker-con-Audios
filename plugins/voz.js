import config from '../config/config.js'
import { findMedia, download, applyVoice, VOICE_EFFECTS } from '../utils/media.js'

export default {
  name: 'voz',
  aliases: ['voice', 'efecto'],
  help: 'Efectos de voz: #voz ardilla | grave | eco | robot | rapido | lento',
  async run({ sock, m, jid, args, reply }) {
    const list = Object.keys(VOICE_EFFECTS).join(', ')
    const effect = (args[0] || '').toLowerCase()
    const media = findMedia(m)

    if (!media || !['videoMessage', 'audioMessage'].includes(media.type) || !VOICE_EFFECTS[effect]) {
      return reply(`Responde a un audio con *${config.prefix}voz <efecto>*\nEfectos: ${list}`)
    }
    const buffer = await download(sock, media.message)
    const audio = await applyVoice(buffer, effect)
    await sock.sendMessage(jid, { audio, mimetype: 'audio/mpeg' }, { quoted: m })
  }
}
