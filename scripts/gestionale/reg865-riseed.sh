#!/bin/sh
# Ricrea i dati di prova di REG-865 sul DB dev e l'elenco degli id per le catture.
set -e
DOTENV_CONFIG_PATH=.env.dev NODE_OPTIONS=--require=dotenv/config npx ts-node --compiler-options '{"module":"commonjs"}' scripts/gestionale/reg865-dati-prova.ts seed | tail -1
mkdir -p "${OUT_DIR:-/tmp/hiro-anteprime/reg-865/raw}"
pnpm -s db:dev:query "SELECT split_part(email,'@',1) AS slug, id FROM \"User\" WHERE email LIKE '%@fascicolo.reglo.test'" 2>/dev/null \
  | python3 -c "import json,sys; d=json.load(sys.stdin); json.dump({r['slug']:r['id'] for r in d}, open('${OUT_DIR:-/tmp/hiro-anteprime/reg-865/raw}/allievi.json','w'))"
