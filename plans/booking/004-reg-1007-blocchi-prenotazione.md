# 004 — REG-1007: blocchi alla prenotazione dell'allievo (backend)

Contratto: `reglo-mobile-worktrees/reg-1005/plans/booking/003-contratto-backend-blocchi.md`.
Regola di Tiziano: ogni blocco si vede al tocco di «Prenota una guida», mai un rifiuto dopo giorno e ora.
Solo backend web (`reglo`), mobile già fatto altrove. Campi nuovi solo additivi; app 2.5.1 in prod non deve rompersi.
Niente migrazioni, niente job Trigger.dev.

## Fasi

1. **Settimana in ora italiana** (punto 3) — `lib/autoscuole/weekly-lessons.ts`: `weekBoundsRome`/`weekKeyRome`
   (lunedì 00:00 Europe/Rome, ora legale compresa), usate da conteggio, chiavi di `weeklyLimit.weeks` e dai punti
   di `autoscuole.actions.ts` che oggi usano `weekBoundsUtc`. Test unitari sui confini (lunedì 00:30 di inverno ed estate).
2. **Un solo calcolo del limite settimanale** (punto 4) — helper `resolveStudentWeeklyLimit` (limite attivo, esente,
   priorità esame, limite del gruppo istruttore, unità) usato da conferma, `date-availability`, `booking-options`,
   Passaguida e posti liberati: la mappa e la conferma non possono più divergere.
3. **Giorni riservati agli esami** (punto 1, priorità alta) — `lib/autoscuole/exam-priority.ts`: calcolo in blocco
   per un intervallo di giorni (oggi è N+1: 3 query per ogni allievo dell'autoscuola, per giorno). Giorni in ora
   italiana. `date-availability` spegne quei giorni; `available-slots` toglie gli orari (tranne quelli dopo la fine
   dell'esame, regola di oggi); la conferma usa lo stesso calcolo.
4. **Motivo per giorno** (punto 2) — `dayReasons` in `date-availability` per ogni giorno spento.
5. **Codici stabili sui rifiuti** (punto 5) — `code` aggiunto ai rifiuti di `ensureStudentCanBookFromApp`,
   `createBookingRequest`, `respondWaitlistOffer`, `respondSwapOffer`; messaggi invariati.
6. **Offerte e Passaguida filtrate** (punto 6) — `getWaitlistOffers` e `listSwapOffersVisibleTo` (lista + recupero
   notifiche) nascondono ciò che verrebbe rifiutato (settimana piena, crediti che non coprono la durata, giorno
   riservato agli esami per le offerte).
7. **Soglia guide da pagare** (punto 7) — `booking-options.unpaidThreshold`.
8. **Test, docs, ship staging** — test unitari, `docs/features/*` aggiornati, merge origin/staging, ship, verifica deploy.

## Stato
- Fatto: ricognizione, worktree `reglo-worktrees/reg-1007` su `feat/reg-1007-blocchi-prenotazione` (da origin/staging 59f981e4).
- In corso: attesa ok di Tiziano sul piano.
- Prossimo passo: Fase 1 dopo l'ok.
- Decisioni: (in attesa) posti liberati e limite settimanale, vedi domanda nel messaggio.
- File toccati: solo questo piano.
