// Búsqueda de música con fragmentos de 30 s (previews) de APIs públicas: Deezer y Apple Music (iTunes).
const UA = 'StikeritoBot/1.0 (bot de WhatsApp)'

async function getJson(url) {
  const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15_000) })
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  return r.json()
}

export async function searchTrack(query) {
  try {
    const d = await getJson(`https://api.deezer.com/search?q=${encodeURIComponent(query)}&limit=1`)
    const t = d?.data?.[0]
    if (t?.preview) {
      return {
        title: t.title,
        artist: t.artist?.name,
        album: t.album?.title,
        cover: t.album?.cover_big || t.album?.cover_medium,
        preview: t.preview,
        link: t.link,
        duration: t.duration,
        source: 'Deezer'
      }
    }
  } catch {}
  try {
    const d = await getJson(`https://itunes.apple.com/search?term=${encodeURIComponent(query)}&entity=song&limit=1`)
    const t = d?.results?.[0]
    if (t?.previewUrl) {
      return {
        title: t.trackName,
        artist: t.artistName,
        album: t.collectionName,
        cover: (t.artworkUrl100 || '').replace('100x100', '600x600'),
        preview: t.previewUrl,
        link: t.trackViewUrl,
        duration: Math.round((t.trackTimeMillis || 0) / 1000),
        source: 'Apple Music'
      }
    }
  } catch {}
  return null
}

export async function downloadBuffer(url) {
  const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(30_000) })
  if (!r.ok) throw new Error(`No se pudo descargar (HTTP ${r.status})`)
  return Buffer.from(await r.arrayBuffer())
}

export const fmtDuration = (s = 0) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
