import { promises as fs } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import config from '../config/config.js'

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

// Limpia el nombre de WhatsApp para usarlo como autor del sticker
function cleanName(n = '') {
  return String(n).replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 40)
}

// Decide qué nombre llevará el sticker:
//   1) lo que la persona configuró con #setname
//   2) el nombre de WhatsApp de quien creó el sticker
//   3) el autor por defecto de config.js
export async function resolveNames(m, sender, sock) {
  const custom = await getName(sender)
  let name = ''
  if (config.authorFromSender !== false) {
    // En mensajes propios WhatsApp no siempre trae pushName: se usa el nombre de la cuenta
    name = cleanName(m.pushName) || (m.key?.fromMe ? cleanName(sock?.user?.name) : '')
  }
  // "Tu nombre" es solo el texto de ejemplo de config.js: si no lo cambiaron, se usa el nombre del paquete
  const defaultAuthor = config.author && config.author !== 'Tu nombre' ? config.author : config.packName
  return {
    packName: custom?.packName || config.packName,
    author: custom?.author || name || defaultAuthor
  }
}
