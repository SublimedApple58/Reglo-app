# Impostazioni dell'account (overlay)

L'overlay a tutto schermo che si apre con `?tab=settings` (menu account →
«Impostazioni»). Codice: `components/pages/Autoscuole/AutoscuoleResourcesPage.tsx`;
le sezioni stanno in `tabs/*`, `VoiceSettingsPane.tsx`, `AspettoSettingsPane.tsx`,
`EvaluationSheetPane.tsx`, `RoadSettingsPane.tsx`, `locked/*` (consorziata senza Reglo).

## Sezioni

Dal piano 004 (20/12/2026) l'**Area personale** è dentro questa pagina: nel menu dell'avatar resta solo «Impostazioni dell'account».
- Primo gruppo: **Il tuo profilo** (`profilo`: foto, email, reimposta password), Informazioni aziendali, Sede e luoghi.
- Ultimo gruppo, dopo Segretaria: **Abbonamento** (`abbonamento`) e **Contratto e fattura** (`documenti`).
- I tre pannelli stanno in `AutoscuoleAreaPersonalePage.tsx` (`ProfiloPane`, `AbbonamentoPane`, `DocumentiPane`), che non è più una pagina.
- `/user/autoscuole/area-personale` reindirizza a `?tab=settings&pane=profilo`; con `?pane=abbonamento|documenti|contratto` va alla voce corrispondente.
- Le voci personali (`PERSONAL_PANES`) ci sono per tutti: con «solo Segretaria» la barra mostra profilo, Segretaria e le voci dell'abbonamento; per la consorziata senza Reglo sono aperte (`AFFILIATE_OPEN_PANES`).
- Misure come le Impostazioni di Airbnb: titolo della barra 28/600 su una riga, voci 16 regolari #222 alte 56 (scelta 600 su #F7F7F7), titolo della sezione 32/600, azioni di riga 16 semibold sottolineate.

Sidebar a sinistra da `lg` in su; sotto `lg` le stesse voci sono una tab bar
(`UnderlineTabs`, design-system §4b-bis). Le sezioni restano montate quando
sono nascoste (`KeepAlivePane`): il cambio sezione è istantaneo.

## Posizione nell'URL (REG-778, 2026-11-24)

`/user/autoscuole?tab=settings&pane=<sezione>&sub=<sotto-scheda>`

- Senza `pane` si apre su **Il tuo profilo** (`profilo`, piano 004), anche con
  «solo Segretaria» e per la consorziata senza Reglo; una sezione non permessa
  torna al profilo.
  `pane=students` e `pane=payments` (link vecchi) portano a `bookings`.
- Cambio sezione = **push** (l'indietro del browser torna alla sezione di
  prima); cambio sotto-scheda = **replace** (al refresh si resta lì, l'indietro
  non ripercorre ogni scheda).
- Si scrive con `window.history` (`settings/settings-url.ts` →
  `writeSettingsUrl`): Next aggiorna `useSearchParams` senza giro sul server.
- Sotto-schede nell'URL con `useSettingsSubTab(keys, fallback)`: legge e scrive
  `sub` solo la sezione a schermo (`SettingsPaneActiveContext`, fornito da
  `KeepAlivePane`). Oggi: Prenotazioni e allievi (`generali`, `limiti`,
  `guide`, `app`, `crediti`/`prezzi`), Promemoria (`allievi`, `istruttori`,
  `mano`, `log`), Segretaria (`linea`, `comportamento`, `orari`, `istruzioni`).
  La scheda di default non compare nell'URL.
- Il dettaglio di un istruttore o di un veicolo (e le sue schede) non è
  nell'URL.

## Link in ingresso

`NovitaDialog`, `InviteCodeDialog`, `StudentWhatsAppButton` (`pane=reminders`
+ ancora del benvenuto → scheda «Manuale»), `AutoscuoleVoicePage`
(`pane=voice`), `AutoscuoleRoadPage` (`pane=road`), redirect di
`/user/settings` (`pane=business`) e `/user/autoscuole/settings`.
