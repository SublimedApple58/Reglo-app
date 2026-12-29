# syntax=docker/dockerfile:1
#
# REG-882 — worker del Portale dell'Automobilista (piano 013, fase 3).
#
# ⚠️ MAI COSTRUITO: sul Mac di sviluppo Docker non c'è (scelta di Tiziano, non si
# installa). Lo script d'avvio è provato SOLO con Node in locale contro il
# Portale finto (`scripts/portale-worker/prova-finto.ts`). Il primo `docker
# build` vero sarà al primo deploy: controllare lì che costruisca e parta.
#
# Contesto di build = radice del repo:
#   docker build -f docker/portale-worker/Dockerfile -t reglo-portale-worker .
# Le esclusioni stanno in `docker/portale-worker/Dockerfile.dockerignore`.
#
# L'immagine ufficiale Playwright ha già Chromium e le sue librerie di sistema.
# La sua versione DEVE essere quella di `@playwright/test` nel pnpm-lock.yaml
# (oggi 1.58.2): se si aggiorna Playwright, si aggiorna anche questa riga.
FROM mcr.microsoft.com/playwright:v1.58.2-noble

WORKDIR /app
ENV CI=true
RUN corepack enable && corepack prepare pnpm@10.15.1 --activate

# Dipendenze (servono anche quelle di sviluppo: `@playwright/test` ed `esbuild`).
# Il postinstall genera il client Prisma, quindi lo schema entra prima.
COPY package.json pnpm-lock.yaml ./
COPY prisma ./prisma
RUN pnpm install --frozen-lockfile

# Solo il codice che il worker usa davvero, poi il pacchetto unico.
COPY tsconfig.json ./
COPY db ./db
COPY lib/portale ./lib/portale
COPY scripts/portale-worker ./scripts/portale-worker
RUN pnpm worker:portale:build

ENV NODE_ENV=production \
    PORT=8080 \
    HOST=0.0.0.0
EXPOSE 8080

# Utente non root dell'immagine Playwright. Con PORTALE_SESSION_STORE=file il
# volume montato su PORTALE_SESSION_DIR deve essere scrivibile da pwuser.
USER pwuser

# Il provider controlla /salute (non tocca il Portale e non vuole token).
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/salute').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"

# `node` diretto (niente pnpm davanti): SIGTERM arriva al worker, che chiude
# sessioni e browser prima di uscire.
CMD ["node", "--enable-source-maps", "dist/portale-worker/avvio.cjs"]
