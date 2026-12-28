import config from '../config/config.js'
import { getContextInfo } from '../utils/media.js'
import { isOwner, isGroupAdmin, getMembers, findSelf, identityDigits, digits } from '../utils/perms.js'
import { removeMute, clearGroup } from '../utils/muted.js'

export default {
  name: 'unmute',
  aliases: ['desmutear', 'desilenciar', 'dessilenciar'],
  help: 'Quita el silencio: #unmute @persona  (o #unmute todos)',
  async run({ sock, m, jid, args, sender, reply }) {
    if (!jid.endsWith('@g.us')) return reply('Este comando solo funciona en grupos.')
    const allowed = (await isOwner(sock, m, jid, sender)) || (await isGroupAdmin(sock, jid, sender))
    if (!allowed) return reply('Solo el dueño del bot y los admins pueden quitar el silencio.')

    if ((args[0] || '').toLowerCase() === 'todos') {
      const n = await clearGroup(jid)
      return reply(n ? `🔊 Listo, se quitó el silencio a ${n} persona(s).` : 'Nadie estaba silenciado.')
    }

    const ctx = getContextInfo(m)
    const targets = [...(ctx.mentionedJid || [])]
    if (!targets.length && ctx.participant) targets.push(ctx.participant)
    if (!targets.length) {
      return reply(`Menciona a la persona o responde a un mensaje suyo:\n*${config.prefix}unmute @persona*\nPara todos: *${config.prefix}unmute todos*`)
    }

    const members = await getMembers(sock, jid)
    const freed = []
    for (const t of targets) {
      const ids = identityDigits(findSelf(members, t), t)
      if (await removeMute(jid, ids)) freed.push(t)
    }
    const text = freed.length
      ? `🔊 ${freed.map((j) => '@' + digits(j)).join(', ')} ya puede(n) escribir de nuevo.`
      : 'Esa persona no estaba silenciada.'
    await sock.sendMessage(jid, { text, mentions: freed }, { quoted: m })
  }
}
