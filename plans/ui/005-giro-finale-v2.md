# 005 — Giro finale UI v2: scheda allievo, filtri, Road

Richiesta di Tiziano (20/12/2026), ramo `feat/web-ui-v2`. Priorità: fluidità, poi esperienza, poi Airbnb.

## Obiettivo
1. **Dettaglio allievo**: la card in alto (avatar grande, nome, colonna Ore di guida / Guide / Pratica) diventa ariosa e calma: niente scatola stretta, gerarchia chiara, numeri come righe discrete o riepilogo leggero (profilo Airbnb senza card claustrofobica).
2. **Filtri**: i filtri dell'Agenda v3 tornano simili a quelli di produzione (`origin/main`, `filters/ToolbarFilters.tsx`: bottone → elenco dei filtri → dialog a caselle), ripuliti nello stile v2. In Allievi i filtri passano da pannello laterale a DIALOG con lo stesso stile, in un componente condiviso.
3. **Road** (sezione della web app) rifatta v2 come le altre, nessuna funzione persa.

4. **Pannelli laterali**: tutti i drawer dell'app si chiudono anche con un clic fuori (componente unico).
5. **Icone 3D nuove**: Road, «Quiz in aula» (aula con lavagna/banchi e schermo dei quiz), «Documenti». Generate su Gemini (abbonamento, mai API) con il metodo del design system, reference vere di Airbnb; PNG trasparenti anche per il mobile.

## Fasi
**Cambio di piano di Tiziano (20/12/2026): niente tavole né anteprime, implementazione diretta e tutto su staging appena pronto; lui controlla dopo.**
1. Scheda allievo ariosa (1) + pannelli che si chiudono con clic fuori (4).
2. Filtri condivisi: Agenda v3 come prod ripuliti, Allievi in dialog (2).
3. Road v2 (3).
4. Icone 3D (5).
5. Merge origin/staging, ship su staging, deploy verificato.

## Stato
- **Fatto**: tutte le fasi, su STAGING il 20/12/2026 (3c40040f, Vercel success, niente migrazioni). Fase 1 scheda allievo + clic fuori (b77fe6ba) · fase 2 filtri condivisi (ff7fbe6c) · fase 3 Road v2 (3c40040f, agente) · fase 4 icone 3D Gemini (6d894c78) · fase 5 merge di origin/staging (già allineato) e push.
- **In corso**: —
- **Prossimo passo**: QA di Tiziano su staging.reglo.it; mobile: rigenerare `assets/web/nav/road-3d.png` @1x/@2x/@3x dal nuovo PNG (non fatto).
- **Decisioni**: filtri come prod (menu → dialog per filtro, CTA «Mostra N» contata sulla bozza); Vista dell'Agenda = voce del menu con «Applica»; «Contatti e accesso» tiene il vecchio cellulare (`contatti-telefono-3d.png`); Road rifatta sul posto, senza `?v2=0`; mappe Road non viste in headless (manca WebGL).
- **File toccati**: `components/agenda-v3/*`, `components/students-v2/*`, `components/pages/Autoscuole/road/*`, `public/images/{nav/road-3d.png,3d/aula-quiz-classe-3d.png,3d/cartellina.png,3d/contatti-telefono-3d.png}`, `docs/features/{agenda-v3,allievi-v2,reglo-road}.md`, `docs/INDEX.md`.
