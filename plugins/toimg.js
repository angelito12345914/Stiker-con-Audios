import { findMedia, download, webpToPng } from '../utils/media.js'

export default {
  name: 'toimg',
  aliases: ['aimg'],
  help: 'Convierte un sticker en imagen',
  async run({ sock, m, jid, reply }) {
    const media = findMedia(m)
    if (!media || media.type !== 'stickerMessage') {
      return reply('Responde a un sticker con este comando.')
    }
    const buffer = await download(sock, media.message)
    const image = await webpToPng(buffer)
    await sock.sendMessage(jid, { image }, { quoted: m })
  }
}
