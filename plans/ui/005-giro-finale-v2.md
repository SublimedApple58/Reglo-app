# 005 — Giro finale UI v2: scheda allievo, filtri, Road

Richiesta di Tiziano (20/12/2026), ramo `feat/web-ui-v2`. Priorità: fluidità, poi esperienza, poi Airbnb.

## Obiettivo
1. **Dettaglio allievo**: la card in alto (avatar grande, nome, colonna Ore di guida / Guide / Pratica) diventa ariosa e calma: niente scatola stretta, gerarchia chiara, numeri come righe discrete o riepilogo leggero (profilo Airbnb senza card claustrofobica).
2. **Filtri**: i filtri dell'Agenda v3 tornano simili a quelli di produzione (`origin/main`, `filters/ToolbarFilters.tsx`: bottone → elenco dei filtri → dialog a caselle), ripuliti nello stile v2. In Allievi i filtri passano da pannello laterale a DIALOG con lo stesso stile, in un componente condiviso.
3. **Road** (sezione della web app) rifatta v2 come le altre, nessuna funzione persa.

## Fasi
1. Tavole oggi | proposta di (1) e (2) in `/tmp/hiro-anteprime/web-v2/giro-finale/` — ok di Tiziano.
2. Codice di (1) e (2), verifica headless, staging.
3. Tavole di Road — ok di Tiziano.
4. Codice di Road, verifica headless, staging.

## Stato
- **Fatto**: —
- **In corso**: fase 1 (ricognizione e tavole).
- **Prossimo passo**: catture «oggi» della scheda allievo, dei filtri Agenda v3, dei filtri di prod (agenda vecchia, `?v3=0`) e dei filtri Allievi; poi anteprime HTML e tavole.
- **Decisioni**: —
- **File toccati**: —
