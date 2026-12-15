import config from '../config/config.js'

export default {
  name: 'menu',
  aliases: ['help', 'ayuda'],
  help: 'Muestra los comandos',
  async run({ plugins, reply }) {
    const p = config.prefix
    const lines = [...new Set(plugins.values())]
      .map((pl) => `• *${p}${pl.name}* — ${pl.help}`)
      .join('\n')
    await reply(`*${config.packName}*\n\n${lines}`)
  }
}
