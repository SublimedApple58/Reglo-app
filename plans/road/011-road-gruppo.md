# Piano 011 — Road per le guide di gruppo (REG-801)

> **Approvato da Tiziano il 29/11/2026 con tre decisioni** (vedi «Decisioni»). In corso: backend fatto (sotto-task 1 e 2, solo sul branch, migrazione applicata al solo DB dev); app e web aspettano le anteprime.
> Worktree: web `reglo-worktrees/reg-801`, mobile `reglo-mobile-worktrees/reg-801`, branch `feat/reg-801-road-gruppo`.

## Decisioni di Tiziano (29/11/2026)

1. **Niente convoglio.** La posizione dei partecipanti in moto e l'avviso «si è staccato» escono dallo scope. Il telefono dell'allievo non viene mai tracciato. Nessun interruttore nuovo.
2. **Gruppi auto: «chi guida adesso».** Gli allievi si alternano al volante della stessa auto; a guida finita ognuno vede **solo i tratti in cui guidava lui**.
3. **Gruppi moto in Birilli: Road senza mappa.** In piazzale niente mappa: solo segnalazioni e pagellino per allievo, con un'interfaccia pensata apposta («Piazzale»). In Strada resta la mappa.

## Da dove si parte

- Oggi Road esclude i gruppi in modo esplicito (`isRoadEligibleLesson`) e ha una sessione per guida (`RoadSession.appointmentId` unico).
- Una guida di gruppo è un contenitore più una riga-posto per allievo. Presenze, nota e pagellino sono già per posto, quindi per allievo.
- **Gruppo auto**: una sola auto, gli allievi si alternano alla guida, l'istruttore è a bordo. Il GPS del telefono vale per tutti. Serve sapere chi guida adesso.
- **Gruppo moto su strada**: ogni allievo sulla sua moto, l'istruttore nell'auto al seguito. GPS, km e traccia sono dell'auto al seguito (come REG-753).
- **Gruppo moto in piazzale (Birilli)**: nessun percorso da registrare.
- Il precedente più vicino è Road Exam: una sessione per più righe, ancorata a una di esse, con `mode` e `startedById`.

## Le tre forme di una Road di gruppo

| Forma | Quando | Mappa e GPS | Per allievo |
|---|---|---|---|
| **Auto** | gruppo `standard` | sì | turni «Alla guida», segnalazioni, tratti dei suoi turni, pagellino |
| **Moto · Strada** | gruppo `moto`, tipo `strada` | sì (auto al seguito, grafica REG-753) | segnalazioni, traccia dell'uscita, pagellino |
| **Moto · Piazzale** | gruppo `moto`, tipo `birilli` | **no** (GPS spento) | segnalazioni e pagellino |

Gruppo moto senza tipo: il foglio di avvio chiede «Strada» o «Piazzale» e lo salva sul contenitore (`motoLessonType`). La domanda «Vuoi passarla a Strada?» di REG-753 nei gruppi non serve: il tipo decide l'interfaccia.

## 1. Fisso o configurabile

**Fisso.** Con Road e guide di gruppo accesi c'è e basta, come Road libero e REG-753. Nessuna impostazione nuova. Cosa vede l'allievo a guida finita resta sotto «Mostra note e percorsi nell'app allievi» (`studentNotesEnabled`).

## 2. Chi vede cosa

| Chi | Durante | Dopo |
|---|---|---|
| **Istruttore, app** | Una sola sessione per l'uscita. Testata «Gruppo · 3 allievi». Auto: «Alla guida: Luca», con cambio turno. «Segnala» chiede prima l'allievo, poi il tipo. Piazzale: schermata a persone, senza mappa. | Riepilogo a persone: per ognuno km (dove ha senso), segnalazioni, pagellino e nota. Ripasso un allievo alla volta. |
| **Allievo, app** | Niente. Mai nomi o errori degli altri. | Nel dettaglio della sua guida di gruppo «Il tuo percorso» con solo le sue segnalazioni. Auto: i tratti dei suoi turni. Moto · Strada: la traccia dell'uscita. Piazzale: solo segnalazioni e pagellino, senza mappa. |
| **Titolare, web** | «Dal vivo»: un mezzo per gruppo («Marco · Gruppo 3»); i gruppi in piazzale stanno in lista senza mezzo sulla mappa. «Oggi» include i gruppi. | «Storico»: una riga per uscita. Dettaglio con selettore a tab sottolineate «Tutti · Luca · Marta» (piazzale: senza mappa). Tab Road della scheda allievo e punti critici contano le segnalazioni dell'allievo giusto. |
| **Titolare, app** | Il titolare-istruttore usa Road come un istruttore. Il titolare puro resta com'è oggi (Road dal vivo solo sul web). | «Road di <allievo>» include le uscite di gruppo, senza schermate nuove. |

## 3. Piattaforme

- **Backend**: migrazione solo additiva e un ritocco al job di manutenzione, quindi `migrate` e `trigger:deploy:prod` al rilascio.
  - `RoadSession.mode = "group"`, `groupLessonId`, `surface` (`road` | `yard`);
  - `RoadMarker.studentId`;
  - tabella dei turni (`RoadSessionTurn`: allievo, inizio, fine);
  - il job chiude le sessioni di gruppo dimenticate; la tabella nuova si cancella con la sessione (retention 12 mesi).
- **Web**: Dal vivo, Oggi, Storico, dettaglio, scheda allievo.
- **Mobile istruttore** (iOS e Android) e **mobile allievo** (solo lettura a guida finita).
- **Build nativa**: nessuna. Solo OTA su runtime 2.4.2, come REG-753.

## 4. Cosa si riusa

- **Tutto il motore**: tracking, code offline, uploader, calamita OSM, traccia pulita, chiusura senza rete, notte, suoni, Road ridotta.
- **Da Road Exam**: sessione su più righe, `startedById`, ripresa se già avviata.
- **Da REG-753**: quadrante «Cruscotto», moto 3D dall'alto, riga «Al seguito in <auto>».
- **Dai gruppi**: presenze (`setGroupLessonSeatOutcome`), nota e pagellino per posto, roster, anonimato degli altri partecipanti.
- **Fogli e viste**: «Segnala», foglio «Segnalazione», «Tutte le segnalazioni», ripasso, `RoadRouteMap`, dettaglio web, `alignLessonEndToRoad` (applicato a contenitore e posti).
- **Asset**: auto e moto 3D, `persone.png`, avatar con foto ci sono già. Per il Piazzale potrebbero servire simboli 3D degli esercizi (vedi sotto): prima si controlla la web app, poi si generano con la pipeline §0.9.
- **Fuori dalla prima versione**: giro della prossima guida e avvisi dei punti critici in gruppo.

## 5. Piazzale (moto in Birilli)

- GPS spento: niente traccia, niente km, niente calamita. Sessione con `surface = "yard"`.
- Le segnalazioni portano la posizione del piazzale (un solo fix all'avvio, o la sede) e **non entrano nei punti critici né nel giro**.
- Le voci stradali (stop, precedenza, semaforo…) in piazzale non servono. Proposta, da confermare alle anteprime: lista base fissa degli esercizi (slalom, otto, frenata, equilibrio a bassa velocità, partenza e arresto, altro) più le voci personalizzate dell'autoscuola. `RoadMarker.kind` = `yard:<chiave>`.
- Interfaccia: una riga per allievo, tocco sull'allievo → esercizi con «Fatto bene / Da migliorare»; pagellino dell'allievo a un tocco. Una sola CTA: «Termina guida».
- Riepilogo, dettaglio web e vista allievo: stessi blocchi senza mappa.

## 6. Casi limite

- **Assenti**: all'avvio un foglio «Chi c'è?» con tutti presenti di default. Presente porta il posto a `checked_in`, assente a `no_show`. Gli assenti non compaiono in «Segnala» e non hanno resoconto. Si corregge anche a guida in corso.
- **Chi finisce prima**: «Ha finito» sul singolo chiude il suo resoconto a quell'ora e lo toglie da «Segnala». La sessione continua. «Termina guida» chiude tutti i presenti come `completed`.
- **Chi arriva tardi o viene aggiunto dopo**: entra dal roster, il suo resoconto parte da lì.
- **Gruppo vuoto**: niente Road.
- **Più istruttori sullo stesso gruppo**: una sola sessione, la avvia il primo. Il collega vede «Road avviata da Marco» e non ne apre una seconda.
- **Segnalazione senza allievo**: non ammessa. In auto il default è chi guida, in moto l'ultimo scelto.
- **Auto, nessuno «alla guida»** (inizio, cambio in corso): il tratto non è di nessuno; le segnalazioni chiedono l'allievo.
- **Allievo senza app**: nessun impatto, l'app dell'allievo serve solo per rileggere.

## 7. Sotto-task

Ogni sotto-task con interfaccia parte da anteprime ritagliate (HIRO_SHOT in `/tmp/hiro-anteprime/reg-801/`) da approvare prima del codice. Niente push né ship su staging senza ok.

| # | Sotto-task | Punti | Stato |
|---|---|---|---|
| 1 | Backend: sessione di gruppo (migrazione, idoneità, avvio e ripresa, presenze all'avvio, `surface`, fine con agenda allineata) | 3 | fatto 29/11 (solo branch) |
| 2 | Backend: segnalazioni per allievo, turni, voci del piazzale, dettaglio filtrato per allievo, punti critici sull'allievo giusto | 3 | fatto 29/11 (solo branch) |
| 3 | App istruttore: ingresso dal blocco gruppo e dall'invito, foglio «Chi c'è?», scelta Strada/Piazzale se manca il tipo | 2 | da fare |
| 4 | App istruttore: dal vivo con mappa (testata gruppo, «Alla guida» e cambio turno, «Segnala» con scelta allievo, «Ha finito») | 3 | da fare |
| 5 | App istruttore: dal vivo «Piazzale» senza mappa | 3 | da fare |
| 6 | App istruttore: riepilogo a persone, pagellino e ripasso per allievo (anche senza mappa) | 3 | da fare |
| 7 | App allievo: «Il tuo percorso» nel dettaglio della guida di gruppo | 2 | da fare |
| 8 | Web: gruppi in Dal vivo, Oggi, Storico | 2 | da fare |
| 9 | Web: dettaglio con selettore allievo (anche senza mappa) e tab Road della scheda allievo | 3 | da fare |
| 10 | Doc, prova su strada e in piazzale, rilascio | 1 | da fare |

**Totale 25 punti** (bozza: 33, di cui 11 del convoglio tolti; +3 per il Piazzale).

## Registro

- 29/11/2026 — bozza in `/tmp/hiro-anteprime/reg-801/piano.md`; decisioni di Tiziano; piano salvato qui.
- 29/11/2026 — sotto-task 1 e 2 (backend). Migrazione `20261129120000_road_group` applicata a mano sul DB dev (drift di altri: mai `migrate dev`); staging e prod no. Il job Trigger non è stato toccato: nessun `trigger:deploy` per questo backend. Aggiunte al piano: il posto-àncora è il posto con l'id più piccolo fra i presenti; «assente» a guida in corso solo se l'allievo non ha segnalazioni; la tabella `RoadSessionParticipant` tiene chi c'era (le presenze restano sullo stato del posto). Contratto API in `docs/features/reglo-road.md`.

## Decisioni anteprime 29/11

Anteprime dei sotto-task 3–6 (app istruttore): 15 schermate come prototipo HTML fedele (misure, testi, ombre clay dal codice vero). Copia stabile in `reglo-mobile/plans/road/reg-801/` (worktree mobile `reglo-mobile-worktrees/reg-801`): `scatti/`, `proto/`, `icone/`, `README.md`. Originali in `/tmp/hiro-anteprime/reg-801/` (un riavvio li cancella).

**Risposte di Tiziano**
- Schermate **02–08 e 11–14 approvate**: Strada/Piazzale, «Chi c'è?», dal vivo gruppo auto (testata gruppo in alto, «Alla guida» nel pannello), «Chi guida adesso?», «Il gruppo» con menu nativo «Ha finito» ed «È qui», «Segnala» con scelta dell'allievo, toast con il nome, riepilogo a persone, resoconto dell'allievo, ripasso per allievo, pagellino per allievo.
- **01 (invito)**: via le tre righe di testo e la nota in fondo. Restano titolo, card della guida e le due CTA.
- **Regola generale: nessuna riga esplicativa né etichetta superflua, in nessuna schermata.** Le note vanno tolte anche da 02 («Lo ricordiamo sulla guida…») e 03 («Togli la spunta a chi manca…»).
- **Piazzale (09, 10, 15)**: senza mappa va bene, ma la prima versione era asettica. Deve avere vita come Road: hero vero (illustrazione 3D clay del piazzale con birilli e moto, stile delle icone approvate, sfondo bianco), gerarchia a 3 livelli, gli allievi con la loro **moto 3D colorata** al posto delle iniziali, un tocco memorabile ma non pacchiano. «Termina guida» resta **bianca**.
- **Esercizi del piazzale: lista confermata** (slalom, otto, frenata, equilibrio, partenza e arresto, altro). «Altro» riusa `assets/road/f-alt`.
- **Soggetti delle icone approvati**: equilibrio = sassi impilati; partenza/arresto = due bandierine incrociate, una verde e una rossa.

**Scelte di progetto mostrate e passate con le schermate approvate**
- Due ingressi in guida: la testata apre «Il gruppo» (presenze, «Ha finito», pagellino, nota); il volto nel pannello apre «Chi guida adesso?». Nel pannello di gruppo niente tasto Note (sta nel menu dell'allievo): restano pagellino, aspetto, riduci.
- «Ha finito» in un menu nativo iOS sulla riga dell'allievo.
- Riepilogo: una sola CTA che dice il prossimo passo («Ripassa con Luca», poi il successivo, poi «Fine»).
- Griglia degli esercizi a 3 colonne (in «Segnala» restano 4).
- Piazzale v2 (da rivedere con gli asset veri): hero in alto, titolo «Piazzale» + «Fine HH:MM» e minuti grandi a destra, lista con moto colorata, modello della moto e conteggi (pallino rosso/verde + numero); foglio dell'allievo con la sua moto in testata, senza riga d'aiuto.

**Stato degli asset (niente è ancora in `assets/` dell'app)**
- Icone in `plans/road/reg-801/icone/`: **slalom, otto (rifatta), frenata = definitive**; **equilibrio e partenza = vecchie, da rigenerare** con `prompt-equilibrio.txt` e `prompt-partenza.txt` (già con i soggetti approvati).
- **Hero del piazzale: non ancora generato** (`prompt-hero.txt`, terza reference `ref3-moto.png`). Nelle anteprime c'è un hero provvisorio composto in CSS con oggetti già approvati.
- Moto 3D colorate: `plans/road/reg-801/proto/moto/`, ricavate dalla rossa con `proto/moto_colori.py` (solo carrozzeria). Nell'app servirà uno script gemello di `scripts/moto-colori.py` per i 10 colori del veicolo.
- **Gemini**: quota dell'account esaurita il 29/11 fino alle 21:13; restano 3 generazioni (hero, equilibrio, partenza/arresto). Metodo: design-system §0.9, una immagine per chat, stop e chat nuova oltre 2 minuti; a fine generazione chiudere le chat di Gemini e le finestre aperte.

**Prossimi passi decisi da Tiziano**
1. Implementare nel codice vero i sotto-task 3–6 per le schermate approvate e la struttura del Piazzale con asset provvisori pronti da sostituire. Test unitari, typecheck, commit sul branch, niente push. Simulatore solo se serve, uno solo, spento alla fine.
2. Poi le tre generazioni su Gemini, asset nel codice, e anteprime 09, 10, 15 + tavola icone **dall'app vera** con HIRO_SHOT.

**Stato del codice al 29/11 sera**: backend fatto e committato sul worktree web (`cff6ab0`, niente push; migrazione solo sul DB dev), contratto API in `docs/features/reglo-road.md` › «Road per le guide di gruppo». Worktree mobile: nessun codice ancora, solo questa cartella di anteprime.

## Stato al 29/11/2026, ore 21:30 (prima della compattazione)

Branch `feat/reg-801-road-gruppo` su entrambi i repo, **niente push, niente staging**. Web: worktree `reglo-worktrees/reg-801` (da `origin/staging`). Mobile: `reglo-mobile-worktrees/reg-801` (da `origin/master`). Migrazione `20261129120000_road_group` applicata **solo al DB dev**.

### Sotto-task

| # | Cosa | Stato | Commit |
|---|---|---|---|
| 1 | Backend: sessione di gruppo, presenze, fine con agenda allineata | fatto, provato via API | web `cff6ab0` |
| 2 | Backend: segnalazioni per allievo, turni, dettaglio per allievo, piazzale | fatto, provato via API | web `cff6ab0`, `f51d256` (colore del veicolo nel posto) |
| 3 | App istruttore: invito, «Dove guidate oggi?», «Chi c'è?», «Entra in Road» dal foglio del gruppo | fatto; invito e «Chi c'è?» provati nell'app vera; «Dove guidate oggi?» NON provato | mobile `a09fbd0` |
| 4 | App istruttore: dal vivo con mappa (testata gruppo, «Chi guida adesso?», «Il gruppo», «Segnala» con allievo) | fatto; **NON provato sul simulatore** (solo typecheck e test) | mobile `a09fbd0` |
| 5 | App istruttore: Piazzale (dal vivo senza mappa, foglio dell'allievo) | fatto, provato nell'app vera (segnalazioni, conteggi, toast, «Termina») | mobile `a09fbd0`, `30cb87b` (hero e icone) |
| 6 | App istruttore: riepilogo a persone, resoconto, ripasso e pagellino per allievo | fatto; riepilogo del piazzale provato nell'app vera; resoconto, ripasso, pagellino per allievo e riepilogo auto NON provati | mobile `a09fbd0` |
| 7 | App allievo: «Il tuo percorso» nella guida di gruppo (solo i suoi tratti; piazzale senza mappa) | fatto, provato nell'app vera (auto e piazzale); **in attesa dell'ok** | mobile `92dbb15`, `5ac3e5b` |
| 8 | Web: gruppi in Dal vivo, Oggi, Storico | fatto, visto con Playwright; **in attesa dell'ok** | web `025e9a8`, `808721b`, `694af11` |
| 9 | Web: dettaglio con selettore allievo, tab Road della scheda allievo | fatto, visto con Playwright; **in attesa dell'ok** | web `025e9a8`, `61f8a43` (icone piazzale) |
| 10 | Doc finale, QA, rilascio | **da fare** | — |

Test: mobile `npm run test:road` (22 verdi, `tests/road/group.test.ts`), typecheck pulito; web `tests/unit/road` verdi, tsc ed eslint puliti. Le doc dei due repo sono già aggiornate per 1–9 (`docs/features/reglo-road.md` web e mobile, `group-lessons.md`, `student-tabs.md`, INDEX, impact-map).

### Anteprime in attesa dell'ok di Tiziano

Tutte dal vero. App in `/tmp/hiro-anteprime/reg-801/app/` (copia stabile degli scatti dell'app in `reglo-mobile/plans/road/reg-801/scatti/`), web in `/tmp/hiro-anteprime/reg-801/web/` (solo in /tmp: un riavvio le cancella, si rifanno con `backups/reg-801/tmp-reg801-shots.mjs`).

- **App istruttore**: `01-invito.png`, `09-piazzale.png`, `10-piazzale-allievo.png`, `15-riepilogo-piazzale.png`, `16-tavola-icone.png` (ritaglio della 10: slalom, otto, frenata, equilibrio = sassi impilati, partenza e arresto = bandierine verde e rossa, altro).
- **App allievo**: `a1-lista.png` (lista «Fatte» con la moto 3D), `a2-il-tuo-percorso.png` (gruppo auto: solo i suoi due tratti), `a3-il-tuo-piazzale.png` (piazzale con l'hero vero, «Guida di gruppo moto»).
- **Web 1440 px**: `w1-dal-vivo`, `w2-oggi`, `w3-storico`, `w4-dettaglio-tutti`, `w5-dettaglio-allievo`, `w6-dettaglio-piazzale`, `w7-scheda-allievo-road`.
- **Web 390 px**: `m1-dal-vivo-390`, `m2-oggi-390`, `m3-storico-390`, `m4-dettaglio-allievo-390`, `m5-dettaglio-piazzale-390`.

Limiti delle anteprime: nelle catture web la risposta di `/road/headquarters` è simulata (l'autoscuola di prova non ha l'indirizzo della sede e il dialogo copriva tutto); il pagellino non compare perché è spento nell'autoscuola di prova; il Piazzale è stato catturato in «Giorno» (di sera parte in notte: la versione notturna con l'hero vero non è stata catturata, l'hero scontornato è stato controllato su nero).

### Decisioni di design del 29/11

Di Tiziano:
- Niente convoglio; gruppi auto con «chi guida adesso», l'allievo vede solo i suoi tratti; moto in Birilli = Piazzale senza mappa.
- Nessuna riga esplicativa né etichetta superflua; invito con solo titolo, card e due CTA; note tolte da 02 e 03.
- Piazzale con hero vero, moto 3D colorata per allievo, «Termina guida» bianca; lista esercizi confermata; soggetti: sassi impilati (equilibrio), bandierine verde e rossa (partenza e arresto).
- Ok alle cinque scelte: toast «Segnato: Stop · Luca» (forma neutra), niente riga «In nero i tratti…» nel resoconto, menu «⋯» = foglio azioni di sistema (niente build, tutto OTA), toast con «Annulla» in piazzale, conferma su «Ha finito».
- Web: nel Dal vivo l'auto scelta e la sua etichetta restano fuori dalla card.
- App allievo: «Guida di gruppo moto» nel sottotitolo e moto 3D nella lista «Fatte» per le guide moto.

Mie, mostrate nelle anteprime e ancora da confermare:
- App allievo: titolo «Il tuo percorso» sopra la mappa solo nelle guide di gruppo; in piazzale hero + «N min in piazzale · da ripassare · fatti bene».
- Web: selettore a tab sottolineate «Tutti · <allievo>» (`?who=`), card «Gli allievi», uscita in chiaro e tratti dell'allievo in nero; in piazzale niente mappa e niente km; riga del Dal vivo «Alla guida Bruno»; «Oggi» con singole e gruppi insieme.
- Hero del piazzale scontornato (va anche sul nero della notte); in mancanza dell'immagine resta la scena composta a mano.

### Asset

- Generati su Gemini il 29/11 alle 21:15–21:21, tutti al primo tentativo: hero del piazzale (6 birilli invece di 5), equilibrio, partenza e arresto. Originali e prompt in `reglo-mobile/plans/road/reg-801/icone/`; nell'app `assets/road/yard/`, sul web `public/images/road/yard-*.png`.
- **Ancora provvisorie**: le moto di 3/4 colorate degli allievi (`assets/road/motos34/`, 7 tinte su 10 ricolorate dalla rossa).

### Cosa resta

1. **Ok di Tiziano** sulle anteprime qui sopra (e le eventuali correzioni).
2. **Sotto-task 10**: provare sul simulatore il gruppo auto con la mappa (sotto-task 4 e 6: testata, «Chi guida adesso?», «Segnala» con allievo, riepilogo a persone, resoconto, ripasso, pagellino per allievo) e «Dove guidate oggi?»; Piazzale di notte; Android; doc finale; `merge origin/staging` nel branch, staging, QA; rilascio (`migrate:prod`, nessun job Trigger toccato, OTA). Tutto solo con l'ok.
3. **Pulizia dei dati dev, solo DOPO gli ok** (servono per rifare le catture). Elenco in `~/Developer/reglo/backups/reg-801/created.log`, script nella stessa cartella:
   - cancellare le quattro guide di gruppo di prova con le loro sessioni Road (`403b4b7e…`, `2add6f93…`, `a00e9320…`, `e0fd143a…`);
   - `allievo17`: rimettere `groupLessonsOptIn` a false e togliere la disponibilità «Sono libero sempre» messa dall'onboarding;
   - `e2e-grp-elena`: rimettere `password` e `phone` a NULL e togliere quanto scritto dall'onboarding (disponibilità, eventuali flag).
   - Già rimessi a posto: `studentNotesEnabled` dell'autoscuola di prova (false) e `activeCompanyId` di `istruttore@reglo.it` (Reglo E2E).

### Come rifare le catture

Server del worktree web su `:3801` (`NEXTAUTH_URL=http://127.0.0.1:3801 DOTENV_CONFIG_PATH=.env.dev …`); app: `/tmp/reg801-build.sh` (bundle del branch nella `.app` Release del simulatore «Orari iPhone (Claude)» `877DB2C0`, API su `:3801`), flussi Maestro in `/tmp/reg801-maestro/`; per le viste dell'allievo accendere prima `studentNotesEnabled` (`node notes.mjs on`, poi `off`); per l'istruttore spostare `activeCompanyId` su Autoscuola Reglo e rimetterlo. Dati di prova: `seedA.mjs` (gruppo auto), `seedB.mjs` (piazzale), `mkYard.mjs` (gruppo moto da avviare dall'app).


## Stato al 29/11/2026, ore 23:40

**Approvate da Tiziano**: tutte le anteprime web (w1–w7, m1–m5), il piazzale istruttore (09, 10, 15), la tavola delle icone degli esercizi (16), l'allievo in piazzale (a3).

**Fatto stasera (in attesa dell'ok)**
- App allievo, guida di gruppo più evidente con compagni ANONIMI (alternativa A scelta da Tiziano): pila di cerchi `GroupDots` (lui nero con le iniziali, compagni grigi) in card della home, «Prossime guide», «In programma», «Fatte» e nel foglio; in «Il tuo percorso» giro dell'uscita in grigio sotto i suoi tratti, striscia dei turni, «63 min · su 95 alla guida». Backend: `outing` nella risposta dell'allievo (`outingShare`). Commit web `3b20a4e`, mobile `087b4e8`. Anteprime in `/tmp/hiro-anteprime/reg-801/app2/` (a1, a2, a3, h1, h2, h3).
- Web: l'auto 3D di 3/4 vecchia sostituita con quella nuova della mobile (10 tinte, colore del veicolo) ovunque: Road (Dal vivo «In sede» e card in giro), campo Colore del veicolo, dialogo e riga «Nuovo veicolo» (via `veicolo-nuovo.png`). Anteprime in `/tmp/hiro-anteprime/reg-801/web2/` (c1, c2).
- QA senza design: typecheck, lint e test verdi su entrambi i worktree.

**Resta**: ok sulle anteprime qui sopra; `01-invito` ancora senza ok esplicito; prove sul simulatore del gruppo auto con mappa lato istruttore, «Dove guidate oggi?», Piazzale di notte, Android; rilascio (merge origin/staging, staging, QA, prod con `migrate:prod` e OTA) solo con l'ok; pulizia dei dati dev di `created.log` (ora anche due guide di gruppo future e una singola di allievo17) solo dopo gli ok. Non provati nell'app: gruppo moto come prossima guida in home (moto 3D nella card) e mappa a tutto schermo col giro grigio.

## Stato al 30/11/2026, ore 00:00

**Approvate**: auto 3D nuova nel web, `01-invito` (oltre a quanto sopra). **Non approvata**: app allievo giro 1 («troppo poco diverse dalle singole»).
**Giro 2 fatto (in attesa dell'ok)**, mobile `HEAD` del branch: persone al posto dell'auto a destra (grappolo `GroupCluster` in card e righe, pila `GroupDots` in «Fatte» e nel foglio), istruttore davanti, «Guida di gruppo» in testa alla card, auto senza colore bianca anche nella card. Anteprime affiancate alla singola in `/tmp/hiro-anteprime/reg-801/app3/` (h1, h2, h3, a1, a2). Dati dev in più (in `created.log`): guida singola 4b62be1a del 30/11 08:00, annullata dopo la cattura.

## Stato al 30/11/2026, ore 00:50 — WEB IN STAGING

- **Tutte le anteprime approvate** da Tiziano (web, app istruttore, app allievo giro 2, auto 3D nuova).
- **Dati di prova dev puliti** (`backups/reg-801/cleanup.sql`, copie in `pre-clean-*.json`): verificato 0 righe rimaste.
- **Staging**: `origin/staging` = `d890aa0` (fast-forward dal branch, già allineato a `origin/staging`), migrazione `20261129120000_road_group` applicata sul DB di staging, deploy pronto. Verifica in sola lettura: `/road/state` con `eligibleGroupLesson` e catalogo del piazzale, storico/oggi/dal vivo/dettaglio 200, pagine Road e Veicoli senza errori con l'auto nuova.
- **Da fare, solo con l'ok di Tiziano**: QA su staging (elenco nel messaggio di consegna), poi prod: merge → `main`, `pnpm migrate:prod`, nessun job Trigger.dev cambiato; **OTA mobile solo DOPO** backend e migrazione in prod (doppia, runtime 2.4.0 e 2.4.2, `npx patch-package` prima). Mobile fermo al branch locale (`c144e97`), nessun push.
- Non ancora provati nell'app: gruppo auto con mappa lato istruttore («Chi guida adesso?», «Il gruppo», segnala con allievo), riepilogo auto, «Dove guidate oggi?», Piazzale di notte, Android, gruppo moto come prossima guida dell'allievo.
