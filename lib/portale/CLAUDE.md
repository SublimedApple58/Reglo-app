# lib/portale — regole per chi ci lavora (REG-882)

Collegamento al Portale dell'Automobilista **in sola lettura**. Doc della feature: `docs/features/portale-automobilista.md`.
Piani: `~/Developer/reglo/plans/gestionale/015-bot-e-agente-supervisore.md` (bot e agente) e `016-bot-allineato-alle-ricognizioni.md` (copertura).
Ricognizioni del Portale vero: `~/Developer/reglo/plans/gestionale/ricognizione/*.md`.

## Il bot sta SEMPRE al passo con le ricognizioni (decisione 9 del piano 015, Tiziano 25/12/2026)
- Ogni scoperta di una ricognizione (pagina, percorso, campo, messaggio, esito, errore, caso limite) diventa codice del bot **nello stesso giro**:
  - flusso in `bot/flussi/*`;
  - esito nel catalogo `bot/esiti.ts`;
  - pagina identica nel finto `tests/helpers/portale/portale-finto-bot.ts`;
  - prova in `tests/integration/portale/bot-finto.test.ts`;
  - riga nella tabella di copertura del piano 016.
- Nei commenti ogni passo dice da dove viene: `[VERO gg/mm hh:mm]` se è stato visto sul Portale vero, `[FINTO]` se è provato solo sul finto. Ciò che non si è visto non si inventa: si segnala.

## L'agente interviene solo quando il bot non è competente
- Il catalogo unico è `bot/esiti.ts` (`CodiceEsito`, `ESITI`). Ogni codice dice la causa e cosa fa chi chiama: `riprova-dopo`, `login-dopo`, `stop-credenziali`, `stop-tutto`, `errore-nostro`, `nessuna`, `agente`.
- Tutto ciò che non è nel catalogo diventa `escalation`, cioè `BotStop("escalation", …)`:
  - pagina, voce, bottone, campo o tabella mai visti;
  - messaggio del Portale fuori da `MESSAGGI_NOTI`;
  - righe in una tabella le cui colonne si sono viste solo vuote (`risultatiMaiVisti`);
  - un'eccezione qualsiasi.
- `eseguiFlussoBot` prepara la `BotEscalation` con la pagina ancora aperta:
  - flusso, motivo e passi, mascherati;
  - percorso senza query;
  - struttura mascherata;
  - cattura PNG in memoria con la pagina coperta;
  - la consegna a `onEscalation`.
- Il bot non improvvisa mai: niente nuovi tentativi né strade diverse. Anche `captcha` e `login` (motivo sconosciuto) vanno all'agente.
- Le cose «da ricognire» che non bloccano, come le tabelle su più pagine, sono `avvisi` dell'esito. Il bot legge ciò che può e lo dice.
- Il riscontro all'utente per ogni codice è in `bot/messaggi.ts` (`riscontroBot`). Mai dettagli tecnici nei testi.

## Regole ferme (sempre)
- Sola lettura:
  - niente Conferma, invii, modifiche, stampe, esportazioni o pagamenti;
  - `TASTI_VIETATI`, `LINK_VIETATI`, `INVII_VIETATI` in `bot/regole.ts`;
  - la rete del browser ammette solo i POST di ricerca e dettaglio per nome (`SEARCH_SUBMIT`, `DETAIL_SUBMIT` in `reader.ts`).
- Un POST nuovo che non è una ricerca si chiede prima a Tiziano.
- Solo clic: l'unico indirizzo digitato è la home del Portale (`vaiAreaRiservata` esce dal logo, e con la pagina «non disponibile» torna alla home).
- Mai «Stampa» o «Ristampa» del Foglio Rosa (chiude la sessione), «Anteprima Patente», «Modifica», «Nuovo rec. credito». Mai «Visualizza» del TT2112 senza un via apposito.
- Dati: niente nomi, codici fiscali o codici nei log, nei file, nei plans o in chat. I passi riportano solo percorsi e numeri. Le catture si salvano solo mascherate (`catturaMascherata`; il nome dell'autoscuola viene dal Portachiavi).
- Credenziali e PIN:
  - le credenziali stanno solo cifrate nel DB (`PortaleCredential`);
  - la chiave `PORTALE_CREDENTIALS_KEY` del dev sta in `.env.local` E nel Portachiavi, servizio `reglo-portale-key-reg882` (account `reg882`), così se il worktree sparisce le credenziali restano leggibili. Il dev si accende con `scripts/gestionale/reg882-dev.sh` (`--sfondo` per nohup, log in `~/.reglo-portale/dev-3882.log`):
    - se `.env.local` manca o non ha la chiave, la ripesca dal Portachiavi;
    - se manca nel Portachiavi, ci copia quella di `.env.local`;
    - se le due sono diverse o mancano entrambe, si ferma. Non crea mai una chiave nuova, perché renderebbe illeggibili le credenziali salvate.
    - La chiave non si stampa mai.
    - Gli script `reg882-portale-*.ts` leggono `.env.local`: dopo un worktree ricreato, prima si lancia `reg882-dev.sh`;
  - utente e password del Portale stanno anche nel Portachiavi (`reglo-portale-utente-reg882`, `reglo-portale-password-reg882`, account `portale`). `scripts/gestionale/reg882-credenziali-da-portachiavi.ts` li salva nel DB dev come la pagina Impostazioni › Portale (`savePortaleCredential`, PIN escluso). `reg882-dev.sh` lo lancia con `--se-serve`, che scrive solo se la riga manca o non si decifra;
  - il PIN sta solo in memoria o nel Portachiavi;
  - al primo «credenziali errate» ci si ferma (`stop-credenziali`).
- Ritmo:
  - **fra una lettura e l'altra circa 1 minuto** (decisione di Tiziano, 30/12, default di bot e coda: `ritmoMs` dell'esecutore e `PORTALE_CODA_GIRO_SEC` di `vero-locale` a 60 s). Prima era un giro ogni 5–10 minuti. Il 30/12 alle 15:49 un 403 è arrivato dopo 15 ricerche di Sessioni Approvate in ~27 minuti con i clic già distanziati: al 403 si resta fermi come sempre;
  - **almeno 60 secondi fra due RICERCHE, anche dentro la stessa lettura** (Tiziano, 31/12, dopo il 403 delle 10:44 arrivato alla seconda ricerca di Sessioni Approvate, 25 s dopo la prima). Ogni `invia` del bot (ricerca o «Dettaglio», anche le ricerche in GET di PagoPA) passa da `pausaRicerca` (`reader.ts`): 60 s fissi dall'ultima ricerca dello stesso browser + margine casuale fino a 15 s; vale anche fra una lettura e l'altra. Sul finto è 0. Per questo sul vero locale il tempo massimo di un tentativo è 25 minuti (`PORTALE_CODA_TENTATIVO_MIN`, predefinito 10);
  - **ritmo da persona DENTRO ogni giro** (regola di Tiziano, 28/12 dopo il 403 delle 15:15): prima di ogni azione che parte verso il Portale (clic su una voce, invio «Ricerca»/«Dettaglio», scelta di una tendina, scrittura di un campo, spunta) una pausa casuale di 2–6 s, caricamento completo atteso, una richiesta alla volta, mai raffiche. Non si nasconde l'automazione né si aggira il firewall: è l'utenza autorizzata che lavora piano. Lo strumento di ricognizione lo faceva già (`pause`/`pauseAfterLoad` in `percorso.ts`); il bot no, e dal 28/12 lo fa via `ritmoUmano` in `reader.ts` (chiamata in `clickAndWait` e nelle azioni di `bot/pagina.ts`). Sul finto/localhost la pausa è 0, così i test restano veloci;
  - **UN browser e UNA sessione per tutta la giornata** (regola fissa di Tiziano, ribadita il 28/12/2026 dopo il 403 delle 12:23). Mai riavviare il browser né rifare il login per saltare una pausa, per ricaricare codice o per comodità. Il login si rifà solo se la sessione è davvero scaduta, e una volta sola. Il codice nuovo si carica senza chiudere il browser SOLO nel vecchio lettore della demo (tsx: `percorso.ts` si ricaricava a ogni giro). Il worker della coda (`dist/portale-worker/vero-locale.cjs`, piano 018 fase 6) è un bundle esbuild con la chiave della sessione in memoria: il bot (`/bot`) NON si ricarica, e caricare una correzione vuol dire processo nuovo = browser nuovo = login nuovo (verificato il 31/12). Quindi una correzione al bot si carica alla giornata dopo, oppure col via di Tiziano. Vale anche per il bot in produzione: una sessione riusata, mai un login per giro;
  - al 403 Radware stop di tutto (`blocco`): si chiude senza riprovare;
  - con la pagina «non è momentaneamente disponibile» si aspetta (`portale-non-disponibile`, decisione 8): non è un errore di login.
- Mentre gira una sessione sul Portale vero: niente altri browser (prove col finto, e2e, catture); solo codice e unitari (Tiziano, 31/12).
- Il blocco `~/.reglo-portale/niente-login` ferma i login automatici. I test si lanciano con `HOME=$(mktemp -d)`.

## Codice per il browser
- Un componente client non importa VALORI da `lib/portale` (anche una funzione pura tira dentro bot e Playwright, e il dev si rompe con «module not found»): solo `import type`, oppure file puri senza import di valori come `lib/portale/vista-allievo-situazione.ts`.

## Prove
- Unitarie: `npx jest --config jest.unit.config.ts tests/unit/portale`.
- Finto: `HOME=$(mktemp -d) PLAYWRIGHT_BROWSERS_PATH=~/Library/Caches/ms-playwright npx jest --config jest.integration.config.ts tests/integration/portale/bot-finto.test.ts`. Una suite col browser alla volta.
- Nel finto ogni scrittura finisce in `f.scritture`, che deve restare vuoto; `altriPost(f)` elenca i POST oltre a login, SSO e PIN.
