import config from '../config/config.js'
import { findMedia, download, changeSpeed } from '../utils/media.js'

export default {
  name: 'speed',
  aliases: ['velocidad'],
  help: 'Cambia la velocidad de un audio: #speed 1.5',
  async run({ sock, m, jid, args, reply }) {
    const media = findMedia(m)
    if (!media || !['videoMessage', 'audioMessage'].includes(media.type)) {
      return reply(`Responde a un audio con *${config.prefix}speed 1.5* (entre 0.5 y 3).`)
    }
    const factor = parseFloat((args[0] || '').replace(',', '.'))
    if (!factor || factor < 0.5 || factor > 3) {
      return reply('Pon una velocidad entre 0.5 y 3. Ejemplo: *' + config.prefix + 'speed 1.5*')
    }
    const buffer = await download(sock, media.message)
    const audio = await changeSpeed(buffer, factor)
    await sock.sendMessage(jid, { audio, mimetype: 'audio/mpeg' }, { quoted: m })
  }
}
