import { promises as fs } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data')
const file = path.join(dir, 'names.json')

async function readAll() {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'))
  } catch {
    return {}
  }
}

export async function getName(userJid) {
  return (await readAll())[userJid] || null
}

export async function setName(userJid, packName, author) {
  const all = await readAll()
  all[userJid] = { packName, author }
  await fs.mkdir(dir, { recursive: true })
  await fs.writeFile(file, JSON.stringify(all, null, 2))
}

export async function resetName(userJid) {
  const all = await readAll()
  delete all[userJid]
  await fs.mkdir(dir, { recursive: true })
  await fs.writeFile(file, JSON.stringify(all, null, 2))
}
