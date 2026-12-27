import config from '../config/config.js'
import { findMedia, download, imageToWebp, videoToWebp, addExif } from '../utils/media.js'
import { resolveNames } from '../utils/store.js'

export default {
  name: 's',
  aliases: ['sticker', 'stiker'],
  help: 'Foto/video a sticker. Con texto: #s "hola"',
  async run({ sock, m, jid, args, sender, reply }) {
    const media = findMedia(m)
    if (!media || !['imageMessage', 'videoMessage'].includes(media.type)) {
      return reply(
        `Manda una foto o video con *${config.prefix}s*, o responde a uno con ese comando.\n` +
        `Con texto: *${config.prefix}s "tu texto"*`
      )
    }

    const text = args.join(' ').replace(/["“”]/g, '').trim().slice(0, 80)
    const buffer = await download(sock, media.message)
    const webp = media.type === 'videoMessage'
      ? await videoToWebp(buffer, text)
      : await imageToWebp(buffer, text)

    const { packName, author } = await resolveNames(m, sender, sock)
    const sticker = await addExif(webp, packName, author)
    await sock.sendMessage(jid, { sticker }, { quoted: m })
  }
}
