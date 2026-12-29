// Guardado de sesión a prueba de apagones.
// Es igual que useMultiFileAuthState de Baileys (misma carpeta, mismo formato),
// pero cada archivo se escribe primero en un temporal y luego se renombra de golpe.
// Así, si Android cierra Termux a la fuerza, nunca queda un archivo a medias.
// Además guarda una copia de seguridad de creds.json.

import { promises as fs } from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { proto, initAuthCreds, BufferJSON } from '@whiskeysockets/baileys'

const fixName = (file) => file.replace(/\//g, '__').replace(/:/g, '-')

export async function useAtomicAuthState(folder) {
  await fs.mkdir(folder, { recursive: true })
  const full = (file) => path.join(folder, fixName(file))

  // Una cola por archivo: las escrituras del mismo archivo salen en orden
  const queues = new Map()
  const enqueue = (file, task) => {
    const prev = queues.get(file) || Promise.resolve()
    const next = prev.then(task, task)
    queues.set(file, next.catch(() => {}))
    return next
  }

  const writeData = (data, file) =>
    enqueue(file, async () => {
      const target = full(file)
      const tmp = `${target}.${crypto.randomBytes(4).toString('hex')}.tmp`
      await fs.writeFile(tmp, JSON.stringify(data, BufferJSON.replacer))
      await fs.rename(tmp, target) // el cambio es "todo o nada"
    })

  // Las lecturas esperan su turno en la misma cola: nunca se lee un valor viejo
  // mientras hay una escritura pendiente del mismo archivo
  const readData = (file) =>
    enqueue(file, async () => {
      try {
        return JSON.parse(await fs.readFile(full(file), 'utf8'), BufferJSON.reviver)
      } catch {
        return null
      }
    })

  const removeData = (file) =>
    enqueue(file, async () => {
      try {
        await fs.unlink(full(file))
      } catch {}
    })

  // creds.json; si está dañado se usa la copia de seguridad
  let creds = (await readData('creds.json')) || (await readData('creds.json.bak'))
  if (creds) {
    console.log('🔑 Sesión encontrada, se reutiliza.')
  } else {
    creds = initAuthCreds()
  }

  return {
    state: {
      creds,
      keys: {
        get: async (type, ids) => {
          const data = {}
          await Promise.all(
            ids.map(async (id) => {
              let value = await readData(`${type}-${id}.json`)
              if (type === 'app-state-sync-key' && value) {
                value = proto.Message.AppStateSyncKeyData.fromObject(value)
              }
              data[id] = value
            })
          )
          return data
        },
        set: async (data) => {
          const tasks = []
          for (const category in data) {
            for (const id in data[category]) {
              const value = data[category][id]
              const file = `${category}-${id}.json`
              tasks.push(value ? writeData(value, file) : removeData(file))
            }
          }
          await Promise.all(tasks)
        }
      }
    },
    saveCreds: async () => {
      // copia de seguridad de la versión anterior antes de escribir la nueva
      try {
        await fs.copyFile(full('creds.json'), full('creds.json.bak'))
      } catch {}
      await writeData(creds, 'creds.json')
    }
  }
}
