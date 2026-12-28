import config from '../config/config.js'

// Quita el sufijo de dispositivo: 1809...:12@s.whatsapp.net -> 1809...@s.whatsapp.net
const clean = (j = '') => j.replace(/:\d+@/, '@')
export const digits = (j = '') => clean(j).split('@')[0].replace(/\D/g, '')

// Lista de miembros del grupo (con caché de 60 s para no consultar a WhatsApp en cada comando)
const cache = new Map()
export async function getMembers(sock, jid) {
  const c = cache.get(jid)
  if (c && Date.now() - c.t < 60_000) return c.members
  const meta = await sock.groupMetadata(jid)
  cache.set(jid, { t: Date.now(), members: meta.participants })
  return meta.participants
}

export function findSelf(members, sender) {
  const me = clean(sender)
  return members.find((p) =>
    [p.id, p.lid, p.jid, p.phoneNumber].filter(Boolean).map(clean).includes(me)
  )
}

// ¿Es el dueño del bot? (mensajes enviados desde la cuenta del bot, o número en config.owners)
export async function isOwner(sock, m, jid, sender) {
  if (m.key.fromMe) return true
  const owners = (config.owners || []).map((o) => String(o).replace(/\D/g, ''))
  const mine = [digits(sender)]
  if (jid.endsWith('@g.us')) {
    try {
      const self = findSelf(await getMembers(sock, jid), sender)
      if (self) mine.push(...[self.id, self.jid, self.phoneNumber, self.lid].filter(Boolean).map(digits))
    } catch {}
  }
  return owners.some((o) => mine.includes(o))
}

export async function isGroupAdmin(sock, jid, sender) {
  if (!jid.endsWith('@g.us')) return false
  try {
    return Boolean(findSelf(await getMembers(sock, jid), sender)?.admin)
  } catch {
    return false
  }
}

// mode: 'all' (cualquiera) | 'admins' (dueño + admins de grupo) | 'owner' (solo el dueño)
export async function hasAccess(sock, m, jid, sender, mode) {
  if (mode === 'all') return true
  if (await isOwner(sock, m, jid, sender)) return true
  if (mode === 'admins') return isGroupAdmin(sock, jid, sender)
  return false
}

// Todas las identidades (números y LID) de una persona, como dígitos
export function identityDigits(member, fallbackJid = '') {
  const ids = [member?.id, member?.jid, member?.phoneNumber, member?.lid, fallbackJid]
    .filter(Boolean)
    .map(digits)
    .filter(Boolean)
  return [...new Set(ids)]
}

// ¿El bot es admin del grupo? (necesario para poder borrar mensajes de otros)
export async function isBotAdmin(sock, jid) {
  try {
    const members = await getMembers(sock, jid)
    const mine = [sock.user?.id, sock.user?.lid].filter(Boolean)
    for (const id of mine) {
      const me = findSelf(members, id)
      if (me) return Boolean(me.admin)
    }
  } catch {}
  return false
}
