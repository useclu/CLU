#!/bin/bash
cd -- "$(dirname -- "$0")" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v npm >/dev/null 2>&1 && [ -s "$HOME/.nvm/nvm.sh" ]; then . "$HOME/.nvm/nvm.sh"; nvm use default >/dev/null 2>&1 || true; fi
if ! command -v npm >/dev/null 2>&1 || ! command -v node >/dev/null 2>&1; then echo 'Node.js et npm sont requis.'; read -r -p 'Entrée pour fermer…'; exit 1; fi
if ! node scripts/prepare-local.cjs; then read -r -p 'Entrée pour fermer…'; exit 1; fi
npm run dev -- --open --strictPort
status=$?
if [ "$status" -ne 0 ] && [ "$status" -ne 130 ]; then echo 'Si CLU est déjà ouvert, ferme son ancien terminal puis relance ce fichier.'; read -r -p 'Entrée pour fermer…'; fi
exit "$status"
