import config from '../config/config.js'
import { toMp3 } from '../utils/media.js'
import { searchTrack, downloadBuffer, fmtDuration } from '../utils/music.js'

export default {
  name: 'play',
  aliases: ['musica', 'música', 'cancion', 'canción'],
  help: 'Busca una canción y manda un fragmento de 30 s: #play nombre o artista',
  async run({ sock, m, jid, args, reply }) {
    const query = args.join(' ').trim()
    if (!query) return reply(`Escribe qué canción quieres: *${config.prefix}play bad bunny monaco*`)

    const track = await searchTrack(query)
    if (!track) return reply(`No encontré nada para "${query}". Prueba con el nombre y el artista.`)

    const caption =
      `🎵 *${track.title}*\n` +
      `👤 ${track.artist || 'Desconocido'}\n` +
      (track.album ? `💿 ${track.album}\n` : '') +
      (track.duration ? `⏱️ ${fmtDuration(track.duration)} (aquí va un fragmento de 30 s)\n` : '') +
      `\n🔗 Canción completa: ${track.link}\n_Fuente: ${track.source}_`

    if (track.cover) {
      try {
        const image = await downloadBuffer(track.cover)
        await sock.sendMessage(jid, { image, caption }, { quoted: m })
      } catch {
        await reply(caption)
      }
    } else {
      await reply(caption)
    }

    const audio = await toMp3(await downloadBuffer(track.preview))
    await sock.sendMessage(jid, { audio, mimetype: 'audio/mpeg' }, { quoted: m })
  }
}
