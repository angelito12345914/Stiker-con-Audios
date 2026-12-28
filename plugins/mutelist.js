import { isOwner, isGroupAdmin, digits } from '../utils/perms.js'
import { listMutes } from '../utils/muted.js'

export default {
  name: 'mutelist',
  aliases: ['silenciados', 'muteados'],
  help: 'Muestra quién está silenciado en el grupo',
  async run({ sock, m, jid, sender, reply }) {
    if (!jid.endsWith('@g.us')) return reply('Este comando solo funciona en grupos.')
    const allowed = (await isOwner(sock, m, jid, sender)) || (await isGroupAdmin(sock, jid, sender))
    if (!allowed) return reply('Solo el dueño del bot y los admins pueden ver esta lista.')

    const list = await listMutes(jid)
    if (!list.length) return reply('Nadie está silenciado en este grupo.')

    const lines = list.map((e) => {
      const left = e.until ? `${Math.max(1, Math.ceil((e.until - Date.now()) / 60000))} min restantes` : 'sin límite'
      return `• @${digits(e.jid)} — ${left}`
    })
    await sock.sendMessage(
      jid,
      { text: `🔇 *Silenciados*\n${lines.join('\n')}`, mentions: list.map((e) => e.jid) },
      { quoted: m }
    )
  }
}
