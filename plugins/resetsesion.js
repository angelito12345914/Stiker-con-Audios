import { isOwner } from '../utils/perms.js'
import { clearSignalSessions, AUTH_DIR } from '../utils/heal.js'

export default {
  name: 'resetsesion',
  aliases: ['repararsesion', 'arreglarsesion'],
  help: 'Repara la sesión si el bot no responde bien (solo el dueño, no hay que volver a vincular)',
  async run({ sock, m, jid, sender, reply }) {
    if (!(await isOwner(sock, m, jid, sender))) return reply('Solo el dueño del bot puede usar este comando.')
    await reply('🔧 Reparando la sesión... El bot se reinicia solo en unos segundos. No hace falta vincular de nuevo.')
    const n = await clearSignalSessions(AUTH_DIR)
    console.log(`[sesión] #resetsesion: ${n} archivos de cifrado limpiados. Reiniciando...`)
    setTimeout(() => process.exit(1), 1500) // start.sh lo vuelve a encender
  }
}
