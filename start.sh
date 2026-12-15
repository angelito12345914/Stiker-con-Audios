#!/usr/bin/env bash
# Funciona en Termux y en Linux
cd "$(dirname "$0")"

if command -v pkg >/dev/null 2>&1; then
  command -v node   >/dev/null 2>&1 || pkg install -y nodejs
  command -v ffmpeg >/dev/null 2>&1 || pkg install -y ffmpeg
fi

[ -d node_modules ] || npm install
node index.js
