# Piano 012: Road sul web, cornice unica e mappa viva

Ramo `fix/road-web-v2`, worktree `reglo-worktrees/road-web-v2`, da `origin/staging` (8d2f1544).
Ricognizione: `/tmp/hiro-anteprime/road-web/ricognizione.md`. Prototipo cliccabile: `/tmp/hiro-anteprime/road-web/proto/index.html?dir=A` (o `dir=B`).

## Obiettivo

Road diventa una schermata sola, come la ricerca di Airbnb: elenco a sinistra, mappa a destra, sempre la stessa. La mappa mostra ciò di cui parla l'elenco e ci si inquadra da sola. Priorità: fluidità, poi esperienza, poi linguaggio Airbnb.

## Regole della cornice

1. **Primo schermo intero** a 1440×900 e 1280×800: la pagina non scorre, scorre solo l'elenco.
2. **Quattro pill**: Oggi, Storico, Punti critici, Percorsi d'esame. «Oggi» assorbe «Dal vivo»: in giro adesso, più tardi, finite, in sede.
3. **Le pill rispondono subito**: nera al clic, elenchi sempre montati, una sola dissolvenza da 200 ms, nessun rimontaggio con key, nessun salto di altezza.
4. **Niente ingranaggio**: le impostazioni restano in Impostazioni › Reglo Road.
5. **Una sola CTA lime**: «Nuovo percorso», solo in Percorsi d'esame (nell'editor «Salva percorso»).
6. **Il dettaglio guida e l'editor usano la stessa cornice e la stessa mappa**, con un indirizzo condivisibile.

## Cosa inquadra la mappa

| Elenco | Nessuna riga scelta | Riga scelta |
|---|---|---|
| Oggi | auto in giro, il loro percorso fin lì, la sede | l'auto da vicino, oppure il percorso della guida finita |
| Storico | i percorsi delle guide in elenco, chiari | solo quel percorso |
| Punti critici | tutti i punti | l'incrocio da vicino |
| Percorsi d'esame | tutti i percorsi, tratteggiati | solo quel percorso |
| Dettaglio guida | il percorso con le segnalazioni | la segnalazione da vicino |

- Un filtro cambia l'elenco, quindi cambia anche l'inquadratura.
- Movimento circa 600 ms con frenata dolce, interrompibile. Un secondo clic riparte da dove si trova.
- Se l'utente sposta la mappa a mano, l'aggiornamento dal vivo non gliela riporta via: si reinquadra solo a una nuova scelta.
- Al passaggio del mouse si evidenzia, senza muovere la mappa.

## Perché la mappa sembra asettica

1. **È piatta**: tutto sta sullo stesso piano, niente ha un'ombra o un'altezza.
2. **Non c'è gerarchia**: strade grandi e piccole sono dello stesso bianco, su un fondo quasi bianco.
3. **I segnaposti non c'entrano**: dischi neri astratti accanto a icone 3D.
4. **È ferma**: nessun verso di marcia, nessun segno di vita.

## Le due direzioni

### A. Il plastico (consigliata)
Una città in miniatura, come le icone 3D di Reglo. Mappa inclinata, edifici in rilievo color panna con le ombre, alberelli nei parchi.
- Da lontano resta ordinata; da vicino gli edifici si alzano.
- Punti critici: il cartello stesso piantato in strada, col numero di errori. Scelto: cresce e poggia su una pedana lime.
- Percorso: verde bosco con bordo bianco; una luce lime lo ripercorre nel verso di marcia.
- Pro: usa le immagini 3D che già ci sono, è la più riconoscibile.
- Contro: è la più pesante per la scheda grafica; gli edifici possono coprire una via stretta.

### B. La carta illustrata
Una cartina turistica disegnata, vista dall'alto. Il carattere viene dal colore: viali color miele, parchi con le chiome, acqua piena, edifici appena accennati.
- Punti critici: goccia bianca con l'immagine dell'errore, più grande dove si sbaglia di più. Scelta: anello lime.
- Percorso: verde bosco con le freccine del verso.
- Pro: la più leggibile e leggera, e la più facile da portare identica nell'app.
- Contro: meno sorprendente; ricorda di più una mappa tradizionale.

In tutte e due: nomi delle vie solo da vicino e sempre nell'editor, niente quartieri, niente blu, niente nero sulla mappa, lime solo su scelta, partenza e luce del percorso. L'attribuzione OpenStreetMap / OpenFreeMap resta: è un obbligo di licenza.

## Fasi

### Fase 1. Piano e anteprime
Le due direzioni a 1440 e le schermate di oggi con le X. Serve l'ok di Tiziano.

### Fase 2. Stile della mappa e segnaposti
Direzione scelta, colori come token, segnaposti nuovi. Prova di fluidità su un Mac vero prima di andare avanti: se il plastico scatta, meno edifici o inclinazione più bassa. Vale anche per la scheda allievo e le copertine, che usano lo stesso stile.

### Fase 3. Cornice unica
Una mappa sola, quattro pill, elenchi montati, inquadratura automatica, via l'ingranaggio, periodo dentro Filtri, dati di tutte le pill caricati in anticipo.

### Fase 4. Dettaglio guida
Dentro la cornice, con gli stessi comandi di oggi: avanti e indietro, menu, aggiungi e modifica segnalazione, pagellino, gruppi, piazzale senza mappa.

### Fase 5. Editor dei percorsi e impostazioni
Mappa e «Salva percorso» sempre visibili, un solo suggerimento. Via da Impostazioni la riga che rimanda a Road.

### Fase 6. Casi limite e verifica
Stati vuoti, skeleton totale, sede mancante, schermi da telefono a 390 px, tastiera. Controllo delle transizioni e confronto affiancato con l'anteprima. Documentazione aggiornata.

## Fuori dal piano

La mappa dell'app: se la direzione piace, sarà un lavoro a parte su `reglo-mobile`. Nessuna modifica al backend prevista.

## Stato

**Fatto**
- Fase 1: piano e anteprime (`cc84a557`).
- Fase 2: stile «plastico» e segnaposti (`840f5c55`, `cd7191fe`).
- Fasi 3, 4 e 5: cornice unica, dettaglio guida, editor e Impostazioni (un commit solo: condividono mappa e cornice).
- Fase 6: vuoti, skeleton, 390 px, piazzale e gruppi, documenti, prove E2E.

- In produzione dal 25/12/2026 (`d79b1329`).
- Secondo giro (26/12/2026, ramo `fix/road-web-v3`, `89eaa959`): dettaglio più calmo, camera unica, pill senza lampeggi. Su staging dal 26/12/2026, non in produzione.

**In corso**: in attesa dell'ok di Tiziano sul secondo giro (3 catture mostrate da Hiro).

**Prossimo passo**: col via di Tiziano, controllare `git log origin/main..origin/staging`, portare staging in `main`, verificare deploy e log; poi togliere worktree `road-web-v3`, ramo locale e `/tmp/hiro-anteprime/road-web-v3/`. Se chiede ritocchi: stesso ramo, poi di nuovo staging.

**Decisioni e perché**
- Direzione A, il plastico (Tiziano, 25/12/2026).
- Tracciati neutri grafite con alone bianco e lime solo come accento (Tiziano, 25/12/2026): superano il verde bosco dell'anteprima. Per lo stesso motivo non c'è la luce lime che corre sul percorso: starebbe a contatto con lo scuro.
- I percorsi d'esame tratteggiati nei Punti critici restano (Tiziano, 25/12/2026).
- «Dal vivo» e «Oggi» uniti in «Oggi»; via l'ingranaggio (Tiziano).
- Le card sulla mappa hanno la CTA nera, come fogli e popover; lime solo «Nuovo percorso» e «Salva percorso».
- CTA lime in un piede fisso in fondo alla colonna, non attaccata alle pill (Tiziano, 25/12/2026): «Salva percorso» e, per lo stesso principio, «Nuovo percorso».
- Sul telefono niente bottoni zoom: si pizzica.
- In piazzale, senza percorso, la mappa mostra la sede: la cornice è una sola e un riquadro vuoto sembrerebbe rotto.

**Verificato in locale (dati di staging)**: tipi e lint; prove E2E 644, 645, 655, 657, 660, 713, 716; nessuno scroll di pagina a 1440×900 e 1280×800, nessuno orizzontale a 390; con la build di produzione ogni cambio scheda e apertura sta a 16,7 ms mediani, p95 17,6, nessun fotogramma oltre 34 ms, nessun errore di pagina.

**Solo simulato**: guide di oggi e in corso, guide di gruppo e in piazzale (su staging non ce ne sono). `reg638-road` è aggiornata ma non eseguita: scrive dati nel DB dev.

**File toccati**: `components/pages/Autoscuole/road/**`, le rotte in `app/[locale]/user/(autoscuole)/autoscuole/road/`, `RoadSettingsPane.tsx`, `components/ui/underline-tabs.tsx`, `components/ui/v2/{empty-state,lesson-item}.tsx`, prove E2E, documenti, `CLAUDE.md`.
