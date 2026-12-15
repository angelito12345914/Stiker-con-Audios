import config from '../config/config.js'
import { setName, resetName } from '../utils/store.js'

export default {
  name: 'setname',
  aliases: ['s-name'],
  help: 'Tu nombre en los stickers: #setname Paquete | Autor',
  async run({ args, sender, reply }) {
    const raw = args.join(' ').trim()

    if (!raw) {
      return reply(`Uso: *${config.prefix}setname Paquete | Autor*\nPara volver al nombre por defecto: *${config.prefix}setname reset*`)
    }
    if (raw.toLowerCase() === 'reset') {
      await resetName(sender)
      return reply('✅ Nombre restablecido.')
    }

    const [pack, author = ''] = raw.split('|').map((x) => x.trim())
    if (!pack) return reply('Escribe al menos el nombre del paquete.')

    await setName(sender, pack.slice(0, 40), author.slice(0, 40))
    await reply(`✅ Tus stickers saldrán como:\n*Paquete:* ${pack}\n*Autor:* ${author || '(vacío)'}`)
  }
}
