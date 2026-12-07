# Filtri della lista Allievi (REG-469)

Filtri multi-selezione nella toolbar di **Allievi**, con lo **stesso identico
design di quelli dell'agenda** — richiesta esplicita del ticket. Non una copia:
lo stesso componente.

## Files

| File | Ruolo |
|------|------|
| `components/pages/Autoscuole/filters/ToolbarFilters.tsx` | Il controllo: bottone "Filtri" col pallino, menu delle voci, dialog con le caselle. **Condiviso** con l'agenda. |
| `components/pages/Autoscuole/AutoscuoleStudentsPage.tsx` | Stato dei filtri, opzioni, `filteredStudents`, persistenza. |
| `components/pages/Autoscuole/AutoscuoleAgendaPage.tsx` | Usa lo stesso componente (prima aveva il markup inline). |

## I quattro filtri

| Filtro | Sorgente delle opzioni | Note |
|--------|------------------------|------|
| **Patente** | Le categorie **presenti fra gli allievi**, ordinate | Mostra solo quello che l'autoscuola ha davvero |
| **Cambio** | `TRANSMISSIONS` presenti fra gli allievi | Manuale / Automatico |
| **Luogo** | `getAutoscuolaLocations` + "Senza luogo" | Il gruppo sparisce se non ci sono luoghi |
| **Istruttore** | `instructorMap` + "Senza istruttore" | Il gruppo sparisce se non ci sono istruttori |

Le opzioni di Patente e Cambio si ricavano dagli allievi **non filtrati**:
altrimenti filtrando per "B" sparirebbero A1 e A2 dal dialog, e non si potrebbe
più allargare la selezione senza azzerare.

Le voci "Senza luogo" / "Senza istruttore" (valore `__none__`) esistono perché
sono una domanda che il titolare fa davvero: *chi non ha ancora un istruttore?*

## Dove si applica

`filteredStudents` sta **prima** di `studentsByPhase`. Così contatori dei tab,
paginazione, selezione multipla e blocco in bulk (REG-442) vedono tutti la
stessa lista senza doverlo sapere.

La testata passa a **"X di Y allievi"** quando un filtro è attivo: lasciare il
totale mentre la lista ne mostra meno è una contraddizione a schermo. E le liste
vuote distinguono "non c'è nessuno" da "l'hai nascosto tu"
(*"Nessun allievo con questi filtri"*).

## Persistenza

`localStorage["reglo-students-filters:<companyId>"]` — **per autoscuola**
(REG-841, 2026-12-07). La vecchia chiave globale `reglo-students-filters` si
cancella alla prima apertura e non si legge più: un filtro scelto in
un'autoscuola restava acceso nelle altre. Chiave, lettura e pulizia stanno in
`lib/autoscuole/student-filters.ts` (test in
`tests/unit/autoscuole/student-filters.test.ts`).

Si legge **dopo il mount**, non nello stato iniziale: sul server `localStorage`
non esiste e leggerlo lì farebbe divergere l'HTML. `filtersCompanyId` dice di
quale autoscuola sono i filtri in stato; finché non coincide con l'autoscuola
attiva non si scrive niente (cambiando autoscuola non si copiano i filtri).

Pulizia all'apertura (un filtro fantasma svuoterebbe la lista senza che si
capisca perché — il 7/12 «0 di 27 allievi» in prod per un filtro patente/cambio
rimasto salvato):
- luoghi e istruttori: via gli id che non esistono più (luogo archiviato,
  istruttore rimosso);
- patente e cambio (REG-841): via i valori che nessun allievo dell'autoscuola
  ha. Una volta per autoscuola, sulla prima lista **intera** (`studentsScope.complete`,
  cioè caricata senza ricerca: la ricerca è lato server e su una lista parziale
  toglierebbe filtri validi).

## Lista vuota per i filtri

Se la lista di un tab è vuota con un filtro attivo (e senza ricerca), sotto
«Nessun allievo con questi filtri» c'è il pulsante **«Rimuovi filtri»**
(`Button variant="outline" size="sm"`, come «Apri in agenda»), che azzera tutti
i filtri. Vale per Attesa, Teoria, Pratica e Percorso completato
(`emptyListProps`).

## Lista scrollabile nel dialog (REG-549, 2026-10-02)

Con molte voci (es. "Filtra per veicolo" di un'autoscuola con 15+ mezzi) la lista supera `max-h-72` e scrolla. Prima era un `div` con `-mx-1 … px-1`: il box usciva dalla cassa del dialog e, siccome `DialogContent` è `overflow: visible` con `rounded-[24px]`, su chi ha le **barre di scorrimento sempre visibili** (Windows/Linux, o macOS con il mouse) la barra e il suo fondo bianco si disegnavano sopra l'angolo arrotondato e lo squadravano. Su macOS con trackpad le barre sono overlay e non si vede nulla — per questo va provato forzando `::-webkit-scrollbar`, se no "da me funziona".

Ora la lista è una **cassa sua** (`rounded-[12px] border-[1.5px] border-[#ededed] p-1`), lo stesso pattern delle liste nei pannelli (`ExamOutcomePanel`, pannello esame dell'agenda): la barra vive dentro quel riquadro e non tocca più l'angolo del dialog, e l'ultima riga tagliata cade sul bordo della cassa, dove si legge come "continua" invece che come un errore di rendering. `overscroll-contain` evita che arrivando in fondo si scrolli la pagina dietro.

⚠️ Vale per **tutti** i filtri di **entrambe** le pagine: il componente è uno solo.

## Connections

- → **Agenda**: `ToolbarFilters` è lo stesso file. Chi lo tocca cambia entrambe
  le pagine — è il motivo per cui esiste. L'agenda ci passa Istruttore, Veicolo
  (solo con `vehiclesEnabled`), Tipo e Stato.
- → **Blocco prenotazioni in bulk** (`bulk-booking-block.md`): la selezione
  multipla agisce su `selectableList`, che discende da `studentsByPhase` e
  quindi rispetta i filtri. "Seleziona tutti" seleziona i **filtrati**.
- → **Locations** (`locations.md`) e **REG-392**: il filtro Luogo legge
  `CompanyMember.defaultLocationId`.
- → **Student phase** (`student-phase.md`): i filtri sono ortogonali ai tab di
  fase, si sommano.
