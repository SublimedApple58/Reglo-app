# REG-865 / 866 / 868 / 965 — Fascicolo web della segreteria

> **Stato (10/12/2026)**
> - REG-865, 866, 868: **in produzione** dal 10/12 alle 9:24 (`c5654b67`), poi
>   correzione della fascia grigia sotto il nome alle 9:40 (`eecfd82c`).
>   Migrazioni additive `reg865_photo_verified`, `reg865_dossier_redo`,
>   `reg866_dossier_gate`.
> - REG-965: **su staging** dal 10/12 alle 14:34 (`d3878b9f`), migrazione
>   additiva `20261210040000_reg965_uploaded_by`. Ok di Tiziano per la prod
>   arrivato il 10/12 pomeriggio: il rilascio parte subito dopo questo commit
>   (migrazione prima, poi `main`; nessun job Trigger.dev). Il commit in prod è
>   quello di `main` che contiene questo file.
> - Tutto dietro il modulo «Gestionale», in prod acceso solo su «Autoscuola
>   Reglo».
> - Branch `feat/reg-865-fascicolo-web` (worktree `reglo-worktrees/reg-865`) e
>   `feat/reg-965-caricamento-segreteria` (`reglo-worktrees/reg-965`).
>
> **Cosa è stato fatto**
> - Scheda «Fascicolo» nel dettaglio allievo, lista «Da fare oggi», «Dai il
>   via» con la scelta della fase, cancello dell'app, «Chiedi di rifare».
> - REG-965: «Carica» e «Sostituisci» nella finestra del documento, finestre di
>   compilazione per anagrafica, residenza e certificato, piede fisso a 390 px,
>   via solo a fascicolo completo (pagina e server), «Primo accesso» nel
>   cancello, recupero delle due push, `extraDocuments` per l'app.
> - Documentazione: `docs/features/fascicolo-web.md` (con il contratto per
>   l'app), INDEX, impact-map e i documenti collegati.
>
> Il progetto del gestionale (ricerca, analisi di prodotto, Motorizzazione,
> elenco dei task) sta fuori dal repo, in `~/Developer/reglo/plans/gestionale/`
> (001–006). Le anteprime approvate di partenza sono quelle di REG-844.

## Obiettivo

Dare alla segreteria un posto solo, sul web, dove guardare il fascicolo di un
allievo, confermare ciò che ha caricato, rimandargli ciò che non va e dargli il
via. Con REG-965: poterlo anche completare lei, quando l'allievo porta i
documenti allo sportello.

## Decisioni di Tiziano

**Mattina del 10/12 (REG-865/866/868)**
- Il pulsante si chiama «Dai il via». Approvare il fascicolo e dare il via sono
  un gesto solo.
- Chi si registra dall'app resta su «In attesa di conferma» finché la
  segreteria non approva. Chi era iscritto prima del modulo non viene mai
  bloccato.
- La fase all'approvazione la decide l'impostazione «Chi si registra dall'app
  parte da»; con «In attesa» la sceglie la segreteria.

**Pomeriggio del 10/12 (REG-965)**
1. Sul web «Carica» e «Sostituisci» nella finestra del documento, fronte e
   retro, curato a 390 px.
2. Sul server si registra chi ha caricato ogni immagine.
3. «Primo accesso»: l'allievo creato dalla segreteria entra subito **solo** se
   tutte le voci del fascicolo le ha caricate la segreteria. Fascicolo vuoto, o
   anche una sola voce dell'allievo: aspetta la conferma come tutti.
4. La segreteria **non può** approvare un fascicolo con voci da fare o
   rimandate, nemmeno in blocco: «Dai il via» resta spento, con il motivo. Può
   però completarlo lei dal web.
5. Le push `fascicolo_redo` e `fascicolo_approved` compaiono anche nell'elenco
   notifiche dell'app.
6. Permesso di soggiorno e documenti in più, se rimandati, avranno un passo di
   caricamento nell'app: il server espone ciò che serve.
7. Dopo la prima anteprima: a 390 px «Salva» in un piede fisso sempre
   visibile; finestre di compilazione per anagrafica, residenza e certificato;
   nella card «Manca: …» al posto di «tocca a Elena».
8. Contratto e firma del genitore: per ora restano come implementati (contano
   per il via, non per la regola del «Primo accesso»). Tiziano lo ridiscute.

## Fasi

### Fase 1 — Lettura (REG-865, REG-868)
Una GET per la scheda e una per «Da fare oggi», con le stesse query; la vista è
un file puro con i suoi test.

### Fase 2 — Conferme e «Chiedi di rifare» (REG-865)
Tabella `AutoscuolaDossierRedo` con l'impronta del contenuto: la richiesta si
chiude da sola quando l'allievo rifà la voce. Foto verificata per chiave.

### Fase 3 — Cancello e via (REG-866)
`CompanyMember.dossierGate`, `approveDossier`, via in blocco, push
`fascicolo_approved`.

### Fase 4 — La segreteria completa il fascicolo (REG-965)
Caricamento dal browser passando dal server, autore delle immagini, finestre
di compilazione, firma caricata dallo staff.

### Fase 5 — Regole nuove sul via (REG-965)
`ready` come unica regola; rifiuto sul server da `approveStudentsDossier` e da
`updateStudentPhase`; «Via in sospeso» in «Da fare oggi»; «Primo accesso» nel
cancello.

### Fase 6 — Per l'app (REG-965)
Recupero delle due push con `?supports=`, `extraDocuments`, contratto scritto
in `docs/features/fascicolo-web.md`.

## Cosa cambia per chi ha già il modulo acceso

- Un fascicolo incompleto non riceve più il via: né dalla scheda, né in
  blocco, né col cambio fase dal Riepilogo (per chi ha il cancello chiuso).
- Chi fa il «Primo accesso» con il fascicolo incompleto, o con qualcosa
  caricato da lui, aspetta la conferma.
- Chi non è mai passato dal cancello non viene bloccato.
- Una foto caricata dalla segreteria è già verificata.

## Verifiche fatte

- Unit e integrazione verdi (compreso
  `tests/integration/autoscuole/reg965-go-refusal.test.ts`: senza le due
  guardie del server 10 dei suoi 15 casi falliscono), typecheck e lint puliti.
- Browser in locale sull'autoscuola di prova (`scripts/gestionale/reg965-prova.mjs`):
  residenza, anagrafica e certificato salvati; documento caricato da zero;
  firma sostituita; via dato a un fascicolo completo e spento su uno
  incompleto.
- Staging (`reg965-catture-staging.mjs`, allievo «Test REG422»): caricamento
  vero di un documento con l'autore registrato, residenza salvata, layout a
  390 px, «Via in sospeso».

## Non ancora provato

- «Primo accesso» e recupero delle notifiche da un'app vera (servono le build
  dell'app con il flusso unico).
- Le due push viste su un telefono.

## Aperto

- Contratto e firma del genitore nella regola del «Primo accesso» (punto 8).
- Caricamento dal web solo JPEG, PNG e WebP: niente PDF né HEIC.
- Il cambio fase dal Riepilogo è rifiutato dal server con il messaggio, ma il
  comando non è spento nella pagina.
- Dati di prova rimasti: su dev l'autoscuola «Fascicolo Prova» (pulizia con
  `scripts/gestionale/reg865-dati-prova.ts cleanup`); su staging «Test REG422»
  ha un documento finto e una residenza di prova.
