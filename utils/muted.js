import { promises as fs } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { getMembers, findSelf, identityDigits, digits } from './perms.js'

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data')
const file = path.join(dir, 'muted.json')

// { "<grupo>": [ { ids: ["1809...", "555..."], jid: "...", until: 1735000000000 | null } ] }
let db = null

async function load() {
  if (db) return db
  try {
    db = JSON.parse(await fs.readFile(file, 'utf8'))
  } catch {
    db = {}
  }
  return db
}

async function save() {
  await fs.mkdir(dir, { recursive: true })
  await fs.writeFile(file, JSON.stringify(db, null, 2))
}

function purgeExpired(group) {
  if (!db[group]) return false
  const before = db[group].length
  db[group] = db[group].filter((e) => !e.until || e.until > Date.now())
  if (!db[group].length) delete db[group]
  return before !== (db[group]?.length ?? 0)
}

export async function addMute(group, ids, jid, minutes = null) {
  await load()
  purgeExpired(group)
  const list = (db[group] ||= [])
  const until = minutes ? Date.now() + minutes * 60_000 : null
  const existing = list.find((e) => e.ids.some((i) => ids.includes(i)))
  if (existing) {
    existing.ids = [...new Set([...existing.ids, ...ids])]
    existing.until = until
  } else {
    list.push({ ids, jid, until })
  }
  await save()
}

export async function removeMute(group, ids) {
  await load()
  const list = db[group] || []
  const left = list.filter((e) => !e.ids.some((i) => ids.includes(i)))
  const removed = list.length - left.length
  if (left.length) db[group] = left
  else delete db[group]
  if (removed) await save()
  return removed
}

export async function clearGroup(group) {
  await load()
  const n = db[group]?.length || 0
  delete db[group]
  if (n) await save()
  return n
}

export async function listMutes(group) {
  await load()
  if (purgeExpired(group)) await save()
  return db[group] || []
}

// ¿Quien envió este mensaje está silenciado en este grupo?
export async function isMutedSender(sock, group, sender) {
  await load()
  if (!db[group]) return false // rápido: sin silenciados no se consulta nada
  if (purgeExpired(group)) await save()
  if (!db[group]) return false

  const mine = new Set([digits(sender)])
  try {
    const self = findSelf(await getMembers(sock, group), sender)
    for (const i of identityDigits(self)) mine.add(i)
  } catch {}
  return db[group].some((e) => e.ids.some((i) => mine.has(i)))
}
