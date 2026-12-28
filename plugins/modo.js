import config from '../config/config.js'
import { getSettings, setSetting } from '../utils/settings.js'
import { isOwner } from '../utils/perms.js'

const NAMES = {
  all: '🌎 *Todos* pueden usar el bot',
  admins: '🛡️ Solo *tú y los admins* de cada grupo (en privado, solo tú)',
  owner: '🔒 Solo *tú* (el dueño)'
}

const ALIASES = {
  todos: 'all', todo: 'all', all: 'all', publico: 'all', público: 'all',
  admins: 'admins', admin: 'admins',
  yo: 'owner', owner: 'owner', dueño: 'owner', dueno: 'owner', solo: 'owner'
}

export default {
  name: 'modo',
  aliases: ['acceso', 'access'],
  help: 'Quién puede usar el bot: #modo todos | admins | yo',
  async run({ sock, m, jid, args, sender, reply }) {
    if (!(await isOwner(sock, m, jid, sender))) {
      return reply('Solo el dueño del bot puede cambiar esto.')
    }

    const current = (await getSettings()).access ?? config.access ?? 'all'
    const arg = (args[0] || '').toLowerCase()

    if (!arg) {
      return reply(
        `Ahora mismo: ${NAMES[current]}\n\nCámbialo con:\n` +
        `• *${config.prefix}modo todos*\n• *${config.prefix}modo admins*\n• *${config.prefix}modo yo*`
      )
    }

    const mode = ALIASES[arg]
    if (!mode) return reply('Opciones: *todos*, *admins* o *yo*.')

    await setSetting('access', mode)
    await reply(`✅ Listo. Ahora: ${NAMES[mode]}`)
  }
}
