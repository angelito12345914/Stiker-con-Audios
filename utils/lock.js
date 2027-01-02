// Una sola copia del bot a la vez. Dos copias usando la misma sesión se "pelean"
// y dañan las claves de cifrado (Bad MAC). Si queda una copia vieja, se cierra.
import fs from 'node:fs'
import path from 'node:path'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function alive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

// Solo se toca el proceso si de verdad es este bot (evita cerrar otro programa con el mismo PID)
function isThisBot(pid) {
  try {
    const cmd = fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8')
    const cwd = fs.readlinkSync(`/proc/${pid}/cwd`)
    return cmd.includes('index.js') && path.resolve(cwd) === path.resolve(process.cwd())
  } catch {
    return false
  }
}

export async function acquireLock(dir) {
  const file = path.join(dir, 'bot.pid')
  fs.mkdirSync(dir, { recursive: true })

  try {
    const old = parseInt(fs.readFileSync(file, 'utf8'), 10)
    if (old && old !== process.pid && alive(old)) {
      if (isThisBot(old)) {
        console.log(`⚠️ Había otra copia del bot abierta (PID ${old}). Cerrándola...`)
        try { process.kill(old, 'SIGTERM') } catch {}
        for (let i = 0; i < 20 && alive(old); i++) await sleep(200)
        if (alive(old)) {
          try { process.kill(old, 'SIGKILL') } catch {}
          await sleep(300)
        }
      }
    }
  } catch {}

  fs.writeFileSync(file, String(process.pid))
  process.on('exit', () => {
    try {
      if (fs.readFileSync(file, 'utf8') === String(process.pid)) fs.unlinkSync(file)
    } catch {}
  })
}
