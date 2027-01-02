import config from '../config/config.js'
import { getContextInfo } from '../utils/media.js'
import { getSettings, setSetting } from '../utils/settings.js'
import { isOwner, isGroupAdmin } from '../utils/perms.js'
import { respond, resetHistory, modeName } from '../utils/brain.js'

// Texto del mensaje al que se está respondiendo (para "#ia" sin pregunta)
function quotedText(m) {
  const q = getContextInfo(m).quotedMessage
  return q?.conversation || q?.extendedTextMessage?.text || ''
}

export default {
  name: 'ia',
  aliases: ['bot', 'pregunta', 'ai', 'cerebro'],
  help: 'Pregúntale lo que quieras: #ia ¿quién descubrió América?',
  async run({ sock, m, jid, args, sender, reply }) {
    const sub = (args[0] || '').toLowerCase()

    // #ia on / #ia off  (modo automático en este chat)
    if (sub === 'on' || sub === 'off') {
      const allowed = (await isOwner(sock, m, jid, sender)) || (await isGroupAdmin(sock, jid, sender))
      if (!allowed) return reply('Solo el dueño del bot y los admins pueden cambiar esto.')
      const auto = { ...((await getSettings()).autoai || {}) }
      if (sub === 'on') auto[jid] = true
      else delete auto[jid]
      await setSetting('autoai', auto)
      return reply(
        sub === 'on'
          ? jid.endsWith('@g.us')
            ? '🧠 Modo automático *activado*: responderé cuando alguien le responda a un mensaje mío.'
            : '🧠 Modo automático *activado*: responderé a todo lo que me escriban en este chat.'
          : '🧠 Modo automático *desactivado*. Sigo respondiendo a *' + config.prefix + 'ia pregunta*.'
      )
    }

    // #ia borrar  (olvida la conversación de este chat)
    if (sub === 'borrar' || sub === 'reset') {
      resetHistory(jid)
      return reply('🧹 Listo, olvidé esta conversación.')
    }

    const question = args.join(' ').trim() || quotedText(m)
    if (!question) {
      return reply(
        `🧠 *Mini cerebro* (${modeName()})\n\n` +
        `• *${config.prefix}ia ¿tu pregunta?*\n` +
        `• Responde a un mensaje con *${config.prefix}ia*\n` +
        `• *${config.prefix}ia on* / *off*: responder automáticamente en este chat\n` +
        `• *${config.prefix}ia borrar*: olvidar la conversación`
      )
    }
    await respond(sock, m, jid, sender, question)
  }
}
