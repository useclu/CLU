#!/bin/bash
cd -- "$(dirname -- "$0")" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v npm >/dev/null 2>&1 && [ -s "$HOME/.nvm/nvm.sh" ]; then . "$HOME/.nvm/nvm.sh"; nvm use default >/dev/null 2>&1 || true; fi
if ! command -v npm >/dev/null 2>&1 || ! command -v node >/dev/null 2>&1; then echo 'Node.js et npm sont requis.'; read -r -p 'Entrée pour fermer…'; exit 1; fi
run_checks() { if node scripts/prepare-local.cjs; then npm run check; else return 1; fi; }
report="$PWD/CLU-verification.txt"
run_checks 2>&1 | tee "$report"
status=${PIPESTATUS[0]}
echo "Rapport : $report"
if [ "$status" -eq 0 ]; then echo 'Toutes les vérifications ont réussi.'; else echo 'Au moins une vérification a échoué. Conserve le rapport ci-dessus.'; fi
read -r -p 'Entrée pour fermer…'
exit "$status"
