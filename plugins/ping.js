import os from 'node:os'
import { spawn } from 'node:child_process'
import config from '../config/config.js'

const mb = (n) => (n / 1024 / 1024).toFixed(0) + ' MB'

function fmtUptime(sec) {
  const d = Math.floor(sec / 86400)
  const h = Math.floor((sec % 86400) / 3600)
  const min = Math.floor((sec % 3600) / 60)
  const s = Math.floor(sec % 60)
  return [d && `${d}d`, (d || h) && `${h}h`, `${min}m`, `${s}s`].filter(Boolean).join(' ')
}

function hasFfmpeg() {
  return new Promise((resolve) => {
    const p = spawn('ffmpeg', ['-version'])
    p.on('error', () => resolve(false))
    p.on('close', (code) => resolve(code === 0))
  })
}

export default {
  name: 'ping',
  aliases: ['salud', 'status', 'estado'],
  help: 'Muestra la velocidad y salud del bot',
  async run({ sock, m, jid, plugins }) {
    // Latencia = lo que tarda WhatsApp en aceptar un mensaje
    const t0 = Date.now()
    const sent = await sock.sendMessage(jid, { text: '🏓 Midiendo...' }, { quoted: m })
    const latency = Date.now() - t0

    const mem = process.memoryUsage()
    const ffmpeg = await hasFfmpeg()
    const quality = latency < 800 ? '🟢 Excelente' : latency < 2000 ? '🟡 Normal' : '🔴 Lenta'

    const text =
      `🏓 *Pong!*\n\n` +
      `⚡ Latencia: *${latency} ms*  ${quality}\n` +
      `⏱️ Activo hace: *${fmtUptime(process.uptime())}*\n` +
      `🧠 Memoria del bot: *${mb(mem.rss)}*\n` +
      `💾 Memoria libre del equipo: *${mb(os.freemem())}* de ${mb(os.totalmem())}\n` +
      `🎞️ ffmpeg: *${ffmpeg ? 'OK ✅' : 'NO ENCONTRADO ❌'}*\n` +
      `🧩 Comandos cargados: *${new Set(plugins.values()).size}*\n` +
      `🔊 Sticker con sonido: *${config.soundStickerMode}*\n` +
      `🟩 Node: ${process.version} · ${os.platform()}`

    // Edita el mensaje "Midiendo..." con el resultado; si no se puede, manda uno nuevo
    try {
      await sock.sendMessage(jid, { text, edit: sent.key })
    } catch {
      await sock.sendMessage(jid, { text }, { quoted: m })
    }
  }
}
