import config from '../config/config.js'

// Quita el sufijo de dispositivo: 1809...:12@s.whatsapp.net -> 1809...@s.whatsapp.net
const clean = (j = '') => j.replace(/:\d+@/, '@')

export default {
  name: 'todos',
  aliases: ['tagall', 'everyone', 'all'],
  help: 'Menciona a todos en el grupo: #todos mensaje',
  async run({ sock, m, jid, args, sender, reply }) {
    if (!jid.endsWith('@g.us')) return reply('Este comando solo funciona en grupos.')

    const meta = await sock.groupMetadata(jid)
    const members = meta.participants

    // Solo admins (o el dueño del bot) pueden mencionar a todos, para evitar spam
    if (config.todosOnlyAdmins && !m.key.fromMe) {
      const me = clean(sender)
      const isAdmin = members.some(
        (p) =>
          p.admin &&
          [p.id, p.lid, p.jid, p.phoneNumber].filter(Boolean).map(clean).includes(me)
      )
      if (!isAdmin) return reply('Solo los admins pueden usar este comando.')
    }

    const note = args.join(' ').trim().slice(0, 200)
    const ids = members.map((p) => p.phoneNumber || p.id)

    // Mensajes de máximo 150 menciones, por si el grupo es muy grande
    for (let i = 0; i < ids.length; i += 150) {
      const chunk = ids.slice(i, i + 150)
      const lines = chunk.map((id) => `• @${id.split('@')[0]}`).join('\n')
      const header = i === 0 ? `📢 *Atención a todos*${note ? `\n${note}` : ''}\n\n` : ''
      await sock.sendMessage(
        jid,
        { text: header + lines, mentions: chunk },
        i === 0 ? { quoted: m } : {}
      )
    }
  }
}
