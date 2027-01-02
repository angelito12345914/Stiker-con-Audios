#!/usr/bin/env bash
# Funciona en Termux y en Linux
cd "$(dirname "$0")"
DIR="$(pwd)"

if command -v pkg >/dev/null 2>&1; then
  command -v node   >/dev/null 2>&1 || pkg install -y nodejs
  command -v ffmpeg >/dev/null 2>&1 || pkg install -y ffmpeg
fi

[ -d node_modules ] || npm install

# Cierra copias viejas de ESTE bot que hayan quedado abiertas (dos copias dañan la sesión)
if command -v pgrep >/dev/null 2>&1; then
  for pid in $(pgrep -f "node index.js" 2>/dev/null); do
    if [ "$pid" != "$$" ] && [ "$(readlink /proc/$pid/cwd 2>/dev/null)" = "$DIR" ]; then
      echo "Cerrando una copia vieja del bot (PID $pid)..."
      kill "$pid" 2>/dev/null
    fi
  done
  sleep 1
fi

# Si el bot se cae por un error, se reinicia solo. Con Ctrl+C se apaga de verdad.
while true; do
  node index.js
  code=$?
  if [ "$code" -eq 0 ] || [ "$code" -eq 130 ]; then break; fi
  echo "El bot se cerró (código $code). Reiniciando en 3 segundos... (Ctrl+C para salir)"
  sleep 3
done
