#!/bin/bash
# Start Patchwerk and open it in the browser.
#
#   ./start.sh              # → http://localhost:8270
#   PORT=9000 ./start.sh    # another port
#   NO_OPEN=1 ./start.sh    # don't open a browser
#
# Settings can also live in a .env file next to this script (it is gitignored):
#   OPENROUTER_API_KEY=...  # needed for the assistant and the live DJ
set -euo pipefail
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is not installed (https://nodejs.org)." >&2
  exit 1
fi

# .env, if there is one; what is already set in the environment wins
if [ -f .env ]; then
  while IFS= read -r line || [ -n "$line" ]; do
    [[ "$line" =~ ^[[:space:]]*(export[[:space:]]+)?([A-Za-z_][A-Za-z0-9_]*)=(.*)$ ]] || continue
    name="${BASH_REMATCH[2]}"
    value="${BASH_REMATCH[3]}"
    value="${value%$'\r'}"
    if [[ "$value" =~ ^\"(.*)\"$ || "$value" =~ ^\'(.*)\'$ ]]; then value="${BASH_REMATCH[1]}"; fi
    [ -n "${!name:-}" ] || export "$name=$value"
  done < .env
fi

PORT="${PORT:-8270}"
export PORT
URL="http://localhost:$PORT"

if [ ! -d node_modules/ws ]; then
  echo "Installing dependencies..."
  npm install
fi

if lsof -nP -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1; then
  echo "Port $PORT is already in use. If that is Patchwerk, it is at $URL" >&2
  echo "Otherwise pick another port: PORT=9000 ./start.sh" >&2
  exit 1
fi

if [ -z "${OPENROUTER_API_KEY:-}" ]; then
  echo "Note: OPENROUTER_API_KEY is not set, so the assistant and the live DJ are off."
  echo "      Everything else works. Put the key in .env or export it to turn them on."
fi

# open the browser once the server answers
if [ -z "${NO_OPEN:-}" ]; then
  (
    for _ in $(seq 1 50); do
      if curl -s -o /dev/null "$URL/"; then
        if command -v open >/dev/null 2>&1; then open "$URL"
        elif command -v xdg-open >/dev/null 2>&1; then xdg-open "$URL" >/dev/null 2>&1
        fi
        exit 0
      fi
      sleep 0.2
    done
  ) &
fi

echo "Ctrl+C stops it."
exec node server.mjs
