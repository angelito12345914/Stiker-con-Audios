import config from '../config/config.js'
import { getContextInfo } from '../utils/media.js'
import {
  isOwner, isGroupAdmin, isBotAdmin, getMembers, findSelf, identityDigits, digits
} from '../utils/perms.js'
import { addMute } from '../utils/muted.js'

export default {
  name: 'mute',
  aliases: ['mutear', 'silenciar'],
  help: 'Silencia a alguien en el grupo: #mute @persona [minutos]',
  async run({ sock, m, jid, args, sender, reply }) {
    if (!jid.endsWith('@g.us')) return reply('Este comando solo funciona en grupos.')
    const allowed = (await isOwner(sock, m, jid, sender)) || (await isGroupAdmin(sock, jid, sender))
    if (!allowed) return reply('Solo el dueño del bot y los admins pueden silenciar a alguien.')

    // A quién: las personas mencionadas con @, o la persona a la que se responde
    const ctx = getContextInfo(m)
    const targets = [...(ctx.mentionedJid || [])]
    if (!targets.length && ctx.participant) targets.push(ctx.participant)
    if (!targets.length) {
      return reply(
        `Menciona a la persona o responde a un mensaje suyo:\n` +
        `• *${config.prefix}mute @persona*  (hasta que la reactives)\n` +
        `• *${config.prefix}mute @persona 30*  (por 30 minutos)`
      )
    }

    // Minutos (opcional): el último número suelto del mensaje
    const minutesArg = args.filter((a) => /^\d+$/.test(a)).pop()
    const minutes = minutesArg ? Math.min(parseInt(minutesArg, 10), 60 * 24 * 7) : null

    const members = await getMembers(sock, jid)
    const owners = (config.owners || []).map((o) => String(o).replace(/\D/g, ''))
    const botIds = [sock.user?.id, sock.user?.lid].filter(Boolean).map(digits)

    const done = []
    const skipped = []
    for (const t of targets) {
      const member = findSelf(members, t)
      const ids = identityDigits(member, t)
      if (ids.some((i) => botIds.includes(i))) { skipped.push([t, 'es el bot']); continue }
      if (ids.some((i) => owners.includes(i))) { skipped.push([t, 'es el dueño del bot']); continue }
      if (member?.admin) { skipped.push([t, 'es admin del grupo']); continue }
      await addMute(jid, ids, t, minutes)
      done.push(t)
    }

    const tag = (j) => '@' + digits(j)
    let text = ''
    if (done.length) {
      text += `🔇 ${done.map(tag).join(', ')} ${done.length > 1 ? 'fueron silenciados' : 'fue silenciado'}` +
        (minutes ? ` por ${minutes} min.` : '.') +
        `\nSus mensajes se borrarán automáticamente.`
    }
    for (const [t, why] of skipped) text += `${text ? '\n' : ''}⚠️ ${tag(t)} no se puede silenciar: ${why}.`

    if (done.length && !(await isBotAdmin(sock, jid))) {
      text += '\n\n⚠️ El bot no es admin de este grupo, así que *no podrá borrar* sus mensajes. Hazlo admin para que funcione.'
    }
    await sock.sendMessage(jid, { text, mentions: [...done, ...skipped.map((s) => s[0])] }, { quoted: m })
  }
}
