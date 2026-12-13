#!/usr/bin/env bash
# Corre el prototipo de LiveGuide en tu compu.
# Uso: bash scripts/demo-local.sh   (desde la raíz del repo)
set -euo pipefail
cd "$(dirname "$0")/.."

if ! command -v node >/dev/null 2>&1; then
  echo "Falta Node.js (versión 20 o más nueva): https://nodejs.org" >&2
  exit 1
fi
MAYOR=$(node -p 'process.versions.node.split(".")[0]')
if [ "$MAYOR" -lt 20 ]; then
  echo "Tu Node es $(node -v); hace falta la 20 o más nueva." >&2
  exit 1
fi

echo "→ Instalando dependencias (también copia three.js a public/vendor)…"
npm install

if [ ! -f .env.local ]; then
  cp .env.example .env.local
  echo
  read -r -p "Pegá tu OPENAI_API_KEY (Enter para seguir sin IA, solo modo Simulado): " CLAVE_OPENAI
  read -r -p "Pegá tu ELEVENLABS_API_KEY (Enter para omitir): " CLAVE_11
  node -e '
    const fs = require("fs");
    let t = fs.readFileSync(".env.local", "utf8");
    const [o, e] = process.argv.slice(1);
    if (o) t = t.replace(/^OPENAI_API_KEY=.*$/m, "OPENAI_API_KEY=" + o);
    if (e) t = t.replace(/^ELEVENLABS_API_KEY=.*$/m, "ELEVENLABS_API_KEY=" + e);
    fs.writeFileSync(".env.local", t);
  ' "$CLAVE_OPENAI" "$CLAVE_11"
  echo "→ Claves guardadas en .env.local (no se suben a git)."
fi

if command -v whisper >/dev/null 2>&1; then
  echo "→ Whisper local encontrado: $(command -v whisper)"
else
  echo "→ No encontré el comando 'whisper'. Para usarlo: pip install -U openai-whisper (y ffmpeg)."
fi

URL="http://localhost:3000"
echo "→ Abriendo $URL — tocá «Demo» y después «▶ Reproducir». Ctrl+C para cortar."
( sleep 6; (command -v open >/dev/null && open "$URL") || (command -v xdg-open >/dev/null && xdg-open "$URL") || true ) >/dev/null 2>&1 &
npm run dev
