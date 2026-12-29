#!/usr/bin/env bash
# REG-882: accende il Gestionale dev su :3882 dal worktree reg-882.
#
# La chiave PORTALE_CREDENTIALS_KEY (cifra le credenziali del Portale nel DB dev)
# vive in DUE posti: .env.local (git-ignored) e il Portachiavi di macOS, servizio
# «reglo-portale-key-reg882». Se il worktree sparisce, .env.local si perde ma la
# chiave resta nel Portachiavi e le credenziali salvate restano leggibili.
#   - .env.local senza chiave  → la si ripesca dal Portachiavi;
#   - Portachiavi senza chiave → ci si copia quella di .env.local;
#   - nessuna delle due        → stop. Mai crearne una nuova da qui: renderebbe
#     illeggibili le credenziali già salvate (si decide a mano, con Tiziano).
# La chiave non si stampa mai.
#
# Uso: scripts/gestionale/reg882-dev.sh            (in primo piano)
#      scripts/gestionale/reg882-dev.sh --sfondo   (nohup, log in ~/.reglo-portale/dev-3882.log)
set -euo pipefail

SERVIZIO="reglo-portale-key-reg882"
ACCOUNT="reg882"
PORTA=3882
RADICE="$(cd "$(dirname "$0")/../.." && pwd)"
ENV_LOCAL="$RADICE/.env.local"
cd "$RADICE"

chiave_env() { [ -f "$ENV_LOCAL" ] && grep -E '^PORTALE_CREDENTIALS_KEY=.+' "$ENV_LOCAL" | head -1 | cut -d= -f2- || true; }
chiave_portachiavi() { security find-generic-password -s "$SERVIZIO" -a "$ACCOUNT" -w 2>/dev/null || true; }

DA_ENV="$(chiave_env)"
DA_PC="$(chiave_portachiavi)"

if [ -z "$DA_ENV" ] && [ -z "$DA_PC" ]; then
  echo "Chiave delle credenziali assente sia in .env.local sia nel Portachiavi ($SERVIZIO): fermo." >&2
  echo "Non ne creo una nuova da qui: le credenziali salvate diventerebbero illeggibili." >&2
  exit 1
fi

if [ -z "$DA_ENV" ]; then
  umask 077
  touch "$ENV_LOCAL"
  chmod 600 "$ENV_LOCAL"
  printf 'PORTALE_CREDENTIALS_KEY=%s\n' "$DA_PC" >> "$ENV_LOCAL"
  grep -q '^NEXTAUTH_URL=' "$ENV_LOCAL" || printf 'NEXTAUTH_URL=http://127.0.0.1:%s\n' "$PORTA" >> "$ENV_LOCAL"
  echo ".env.local: chiave ripescata dal Portachiavi."
elif [ -z "$DA_PC" ]; then
  security add-generic-password -s "$SERVIZIO" -a "$ACCOUNT" -l "Reglo Portale chiave credenziali (reg-882)" -w "$DA_ENV"
  echo "Portachiavi: chiave copiata da .env.local."
elif [ "$DA_ENV" != "$DA_PC" ]; then
  echo "La chiave di .env.local è diversa da quella del Portachiavi ($SERVIZIO): fermo." >&2
  echo "Va deciso a mano quale delle due cifra le credenziali nel DB dev." >&2
  exit 1
fi
unset DA_ENV DA_PC

[ -e .env.dev ] || { echo "Manca .env.dev (symlink relativo a ../../reglo/.env.dev)." >&2; exit 1; }

# Credenziali del Portale: se nel DB dev mancano o non si decifrano, si
# rimettono dal Portachiavi (utente e password, mai il PIN). Mai stampate.
if security find-generic-password -s reglo-portale-password-reg882 -a portale >/dev/null 2>&1; then
  DOTENV_CONFIG_PATH=.env.dev NODE_OPTIONS=--require=dotenv/config npx ts-node --transpile-only \
    --compiler-options '{"module":"commonjs","moduleResolution":"node","target":"ES2021","esModuleInterop":true}' \
    scripts/gestionale/reg882-credenziali-da-portachiavi.ts --se-serve 2>&1 | grep -v dotenv || true
fi

if lsof -nP -iTCP:"$PORTA" -sTCP:LISTEN >/dev/null 2>&1; then
  echo "Qualcosa è già in ascolto su :$PORTA: non lo tocco."
  exit 0
fi

export NEXTAUTH_URL="http://127.0.0.1:$PORTA"
export DOTENV_CONFIG_PATH=.env.dev
export NODE_OPTIONS=--require=dotenv/config

if [ "${1:-}" = "--sfondo" ]; then
  mkdir -p "$HOME/.reglo-portale"
  nohup npx next dev --turbopack -p "$PORTA" > "$HOME/.reglo-portale/dev-$PORTA.log" 2>&1 &
  echo "Gestionale dev in avvio su http://127.0.0.1:$PORTA (log: ~/.reglo-portale/dev-$PORTA.log)"
else
  exec npx next dev --turbopack -p "$PORTA"
fi
