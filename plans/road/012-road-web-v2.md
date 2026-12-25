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

**Fatto (Fase 1, commit cc84a557 solo locale)**: ricognizione, risposte di Tiziano, prototipo cliccabile delle due direzioni, 8 catture del nuovo e 3 tavole di oggi con le X. Nessun codice di produzione toccato.

**In corso**: niente. Si aspetta l'ok di Tiziano sulle anteprime, inviate il 25/12/2026.

**Manca**: Fasi 2, 3, 4, 5 e 6.

**Prossimo passo**: avere le due risposte qui sotto. Poi Fase 2: `git fetch` e merge di `origin/staging` nel ramo, `pnpm install` nel worktree, stile scelto in `components/pages/Autoscuole/road/road-map.ts` copiando i valori da `proto/app.js` (oggetto `C`, `style`, `blds`, `names`), segnaposti da `proto/index.html`. Prima della Fase 3, prova di fluidità su un Mac vero.

**Domande aperte per Tiziano**
1. Direzione A (plastico, consigliata) o B (carta illustrata)?
2. Percorsi d'esame tratteggiati nei Punti critici: tolti nell'anteprima, perché la mappa segue l'elenco. Consiglio: toglierli. Alternativa: opzione dentro Filtri.

**Decisioni e perché**
- Cornice unica, mappa che segue l'elenco e si inquadra da sola (Tiziano, 25/12/2026): risolve insieme mappa tagliata, salti fra le pill e pagine vuote.
- «Dal vivo» e «Oggi» uniti in «Oggi», quattro pill (unione di Tiziano, 25/12/2026; nome scelto da noi).
- Via i pallini neri dei punti critici (Tiziano, 25/12/2026: «orrendi»). Lime in piccole dosi, mai a contatto col nero: per questo il percorso è verde bosco `#4C6E12` e non nero.
- Nomi delle vie solo da vicino e sempre nell'editor (delegata a noi): da lontano contano segnaposti e percorso.
- Via l'ingranaggio (Tiziano): le impostazioni sono già in Impostazioni › Reglo Road.
- Margine laterale 40 px invece di 80, solo in Road (nostra, si vede nelle anteprime): dà spazio alla mappa.

**Verificato sul prototipo**: a 1440×900 e 1280×800 la pagina non scorre e la mappa è intera; cambiando pill elenchi e mappa restano gli stessi nodi; nessun errore di pagina.

**Da verificare**: fluidità del plastico su una scheda grafica vera (provato solo headless, con grafica simulata). Card della guida in corso e righe di «Oggi» in produzione: su staging non c'erano guide di oggi, viste solo dal codice.

**Dove sono le anteprime**: `/tmp/hiro-anteprime/road-web/` (`ricognizione.md`, `nuovo-A-*`, `nuovo-B-*`, `oggi-X-*`, cartella `proto/`). Sta in `/tmp`: un riavvio del Mac può cancellarla.

**File toccati**: questo piano e `CLAUDE.md` (regole sulle mappe di Road).
