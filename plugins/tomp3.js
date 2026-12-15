import { findMedia, download, toMp3 } from '../utils/media.js'

export default {
  name: 'tomp3',
  aliases: ['mp3', 'audio'],
  help: 'Saca el audio de un video o nota de voz (responde al mensaje)',
  async run({ sock, m, jid, reply }) {
    const media = findMedia(m)
    if (!media || !['videoMessage', 'audioMessage'].includes(media.type)) {
      return reply('Responde a un video o a un audio con este comando.')
    }
    const buffer = await download(sock, media.message)
    const audio = await toMp3(buffer)
    await sock.sendMessage(jid, { audio, mimetype: 'audio/mpeg' }, { quoted: m })
  }
}
