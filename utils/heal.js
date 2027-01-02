import { promises as fs } from 'node:fs'
import path from 'node:path'

export const AUTH_DIR = 'baileys_auth_info'

// Borra las "sesiones de cifrado" (WhatsApp las vuelve a crear solas) pero conserva
// la identidad del bot (creds.json), así NO hace falta volver a vincular.
export async function clearSignalSessions(folder = AUTH_DIR) {
  let files = []
  try {
    files = await fs.readdir(folder)
  } catch {
    return 0
  }
  let removed = 0
  for (const f of files) {
    if (/^(session|sender-key|sender-key-memory)-/.test(f) || f.endsWith('.tmp')) {
      await fs.unlink(path.join(folder, f)).catch(() => {})
      removed++
    }
  }
  return removed
}

// Avisa cuando hay demasiados errores de descifrado en poco tiempo
export function makeFloodDetector({ limit = 12, windowMs = 60_000, onFlood }) {
  let hits = []
  return () => {
    const now = Date.now()
    hits.push(now)
    hits = hits.filter((t) => now - t <= windowMs)
    if (hits.length >= limit) {
      hits = []
      onFlood()
    }
  }
}
