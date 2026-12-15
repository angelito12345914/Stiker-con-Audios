import { findMedia, download, toVoiceNote } from '../utils/media.js'

export default {
  name: 'tovn',
  aliases: ['vn', 'nota'],
  help: 'Convierte un audio o video en nota de voz',
  async run({ sock, m, jid, reply }) {
    const media = findMedia(m)
    if (!media || !['videoMessage', 'audioMessage'].includes(media.type)) {
      return reply('Responde a un video o a un audio con este comando.')
    }
    const buffer = await download(sock, media.message)
    const audio = await toVoiceNote(buffer)
    await sock.sendMessage(
      jid,
      { audio, mimetype: 'audio/ogg; codecs=opus', ptt: true },
      { quoted: m }
    )
  }
}
