# 003 — Allievo esente dal blocco automatico per pagamenti (Robatto, 31/12/2026)

## Obiettivo
Il titolare sblocca a mano, in modo durevole, un singolo allievo (amici, familiari):
può prenotare anche con guide da pagare. Il blocco automatico resta attivo per tutti gli altri.

## Oggi
- Setting autoscuola `limits.autoBookingBlockEnabled` + soglia in guide o minuti (`lib/autoscuole/unpaid-auto-block.ts`).
- Macchina a stati `resolveUnpaidAutoBlock`, chiamata da `reconcileUnpaidAutoBlock` a ogni lettura/prenotazione
  (`student-booking-pause.ts`, `autoscuole-availability.actions.ts`, 2 punti in `autoscuole.actions.ts`).
- Lo sblocco manuale lascia solo un «watermark»: alla prima guida da pagare in più l'allievo si riblocca. È proprio questo il problema.

## Fasi
1. **Backend**: campo `CompanyMember.unpaidAutoBlockExempt Boolean @default(false)` (migrazione additiva).
   Con l'esenzione attiva, la macchina a stati non blocca mai e scioglie subito un blocco automatico già in corso.
   Un blocco manuale non cambia. Nuova azione `toggleUnpaidAutoBlockExempt` (titolare/admin). Test della macchina a stati.
2. **Web**: interruttore `Switch` «Esente dal blocco per pagamenti» nel foglio «Prenotazioni» della scheda allievo,
   accanto a «Esente dal limite settimanale», visibile solo se l'autoscuola ha il blocco automatico acceso.
3. **Rilascio**: staging + verifica, poi prod (`migrate:prod`) dopo l'ok.

## Stato
- Fatto: ricognizione, piano.
- In corso: —
- Prossimo passo: ok di Tiziano, poi Fase 1.
- Decisioni: il campo va su CompanyMember, perché esiste per singola autoscuola come `weeklyBookingLimitExempt`.
  Mobile non toccato: il blocco si decide solo sul server.
- File toccati: questo piano.
