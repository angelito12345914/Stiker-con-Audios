#!/usr/bin/env bash
# Funciona en Termux y en Linux
cd "$(dirname "$0")"

if command -v pkg >/dev/null 2>&1; then
  command -v node   >/dev/null 2>&1 || pkg install -y nodejs
  command -v ffmpeg >/dev/null 2>&1 || pkg install -y ffmpeg
fi

[ -d node_modules ] || npm install

# Si el bot se cae por un error, se reinicia solo. Con Ctrl+C se apaga de verdad.
while true; do
  node index.js
  code=$?
  if [ "$code" -eq 0 ] || [ "$code" -eq 130 ]; then break; fi
  echo "El bot se cerró (código $code). Reiniciando en 3 segundos... (Ctrl+C para salir)"
  sleep 3
done
