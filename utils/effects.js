// Efectos de voz para #voz. Cada efecto es una cadena de filtros de ffmpeg.
// Para agregar uno nuevo: añade una línea en EFFECTS con { group, filter }.

const RATE = 48000

// atempo solo acepta 0.5–2.0 por filtro, así que se encadena
export function atempoChain(factor) {
  const out = []
  let f = factor
  while (f > 2) { out.push('atempo=2.0'); f /= 2 }
  while (f < 0.5) { out.push('atempo=0.5'); f /= 0.5 }
  out.push(`atempo=${f.toFixed(4)}`)
  return out.join(',')
}

// Cambia el tono (sin cambiar la duración): f > 1 agudo, f < 1 grave
const pitch = (f) =>
  `aresample=${RATE},asetrate=${Math.round(RATE * f)},aresample=${RATE},${atempoChain(1 / f)}`

// Cambia tono Y velocidad juntos (como acelerar un disco)
const speedPitch = (f) => `aresample=${RATE},asetrate=${Math.round(RATE * f)},aresample=${RATE}`

export const EFFECTS = {
  // ---- Animales y divertidas ----
  ardilla:  { group: '🐿️ Animales y divertidas', filter: pitch(1.5) },
  mono:     { group: '🐿️ Animales y divertidas', filter: `${pitch(1.35)},atempo=1.2,vibrato=f=9:d=0.45,aecho=0.7:0.6:45:0.3` },
  delfin:   { group: '🐿️ Animales y divertidas', filter: `${pitch(2.0)},vibrato=f=14:d=0.7,highpass=f=500,aecho=0.8:0.7:70|140:0.35|0.25` },
  pajaro:   { group: '🐿️ Animales y divertidas', filter: `${pitch(1.8)},vibrato=f=16:d=0.65,atempo=1.15` },
  gato:     { group: '🐿️ Animales y divertidas', filter: `${pitch(1.6)},vibrato=f=6:d=0.5,highpass=f=300` },
  bebe:     { group: '🐿️ Animales y divertidas', filter: pitch(1.8) },
  duende:   { group: '🐿️ Animales y divertidas', filter: `${pitch(1.3)},atempo=1.1` },
  chipmunk: { group: '🐿️ Animales y divertidas', filter: speedPitch(1.7) },

  // ---- Graves y monstruos ----
  grave:    { group: '👹 Graves y monstruos', filter: pitch(0.75) },
  gigante:  { group: '👹 Graves y monstruos', filter: `${pitch(0.6)},lowpass=f=3500,aecho=0.8:0.8:90:0.3` },
  monstruo: { group: '👹 Graves y monstruos', filter: `${pitch(0.55)},tremolo=f=7:d=0.4,aecho=0.8:0.85:120:0.4` },
  demonio:  { group: '👹 Graves y monstruos', filter: `${pitch(0.7)},tremolo=f=11:d=0.5,aecho=0.8:0.88:60|180:0.5|0.35` },
  viejo:    { group: '👹 Graves y monstruos', filter: `${pitch(0.88)},tremolo=f=5:d=0.35,vibrato=f=4:d=0.25,lowpass=f=3800` },

  // ---- Raras y de película ----
  robot:    { group: '🤖 Raras y de película', filter: `${pitch(0.9)},aecho=0.8:0.88:6:0.5` },
  dalek:    { group: '🤖 Raras y de película', filter: `tremolo=f=32:d=1,aecho=0.8:0.8:8:0.4` },
  alien:    { group: '🤖 Raras y de película', filter: `${pitch(1.25)},vibrato=f=20:d=0.9,aphaser=type=t:speed=2` },
  fantasma: { group: '🤖 Raras y de película', filter: `${pitch(0.85)},tremolo=f=6:d=0.5,aecho=0.8:0.9:700|1100:0.4|0.3` },
  borracho: { group: '🤖 Raras y de película', filter: `${pitch(0.92)},atempo=0.82,vibrato=f=3:d=0.6,tremolo=f=2:d=0.3` },
  reversa:  { group: '🤖 Raras y de película', filter: 'areverse' },
  coro:     { group: '🤖 Raras y de película', filter: 'chorus=0.5:0.9:50|60|40:0.4|0.32|0.3:0.25|0.4|0.3:2|2.3|1.3' },

  // ---- Lugares ----
  eco:      { group: '🏟️ Lugares', filter: 'aecho=0.8:0.88:60|120:0.4|0.3' },
  cueva:    { group: '🏟️ Lugares', filter: 'aecho=0.8:0.9:1000|1800:0.3|0.25' },
  estadio:  { group: '🏟️ Lugares', filter: 'aecho=0.8:0.9:800|1500|2400:0.5|0.4|0.25' },
  submarino:{ group: '🏟️ Lugares', filter: 'lowpass=f=900,vibrato=f=4:d=0.45,aecho=0.8:0.8:90|180:0.4|0.3' },

  // ---- Aparatos ----
  telefono: { group: '📞 Aparatos', filter: 'highpass=f=500,lowpass=f=3000,volume=1.6' },
  radio:    { group: '📞 Aparatos', filter: 'highpass=f=300,lowpass=f=3400,acrusher=bits=9:mode=log:mix=0.4,volume=1.4' },
  megafono: { group: '📞 Aparatos', filter: 'highpass=f=450,lowpass=f=3800,acrusher=bits=11:mode=log:mix=0.3,volume=2.0' },
  nasal:    { group: '📞 Aparatos', filter: 'highpass=f=300,equalizer=f=1500:t=q:w=2:g=10,volume=1.2' },

  // ---- Tono y velocidad ----
  bajos:    { group: '🎚️ Tono y velocidad', filter: 'bass=g=16,volume=0.9' },
  agudos:   { group: '🎚️ Tono y velocidad', filter: 'treble=g=14' },
  rapido:   { group: '🎚️ Tono y velocidad', filter: atempoChain(1.5) },
  lento:    { group: '🎚️ Tono y velocidad', filter: atempoChain(0.75) }
}

export const EFFECT_NAMES = Object.keys(EFFECTS)

// Lista agrupada para mostrar en el chat
export function effectsList(prefix = '#') {
  const groups = {}
  for (const [name, { group }] of Object.entries(EFFECTS)) (groups[group] ||= []).push(name)
  return Object.entries(groups)
    .map(([g, names]) => `*${g}*\n${names.join(', ')}`)
    .join('\n\n')
}
