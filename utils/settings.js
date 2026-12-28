import { promises as fs } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data')
const file = path.join(dir, 'settings.json')

export async function getSettings() {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'))
  } catch {
    return {}
  }
}

export async function setSetting(key, value) {
  const all = await getSettings()
  all[key] = value
  await fs.mkdir(dir, { recursive: true })
  await fs.writeFile(file, JSON.stringify(all, null, 2))
}
