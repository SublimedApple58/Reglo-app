# REG-981 — Via anche a fascicolo incompleto e revoca del via

Decisione di Tiziano del 17/12/2026. Cambia la regola di REG-965 («il via solo a fascicolo completo»).
Worktree `reglo-worktrees/reg-981`, branch `feat/reg-981-via-fascicolo-incompleto` (da `origin/staging`, `b92d3d0a`).

## Obiettivo
1. La segreteria dà il via anche a fascicolo incompleto, da tutte e tre le strade: «Dai il via», cambio fase e via in blocco.
2. L'app sa che l'allievo è dentro con qualcosa ancora da fare (cosa manca, cosa è stato rimandato). Qui si fa il contratto API; la parte mobile la fa la chat del redesign.
3. La segreteria può togliere il via. L'allievo torna bloccato sul fascicolo finché non riceve di nuovo il via. L'azione sta nella scheda Fascicolo e in «Da fare oggi», con conferma.

Tutto solo a modulo Gestionale acceso. Resta coerente con REG-872: il cancello dei già iscritti si ricava, non si scrive.

## Analisi di prodotto

**Configurabile o fisso?** Fisso, niente impostazioni. È una regola del prodotto: è la segreteria che decide quando far entrare un allievo, e il fascicolo resta visibile all'allievo in ogni caso.

**Dove sta oggi la regola da togliere** (tre punti, più l'interfaccia):
- `approveStudentsDossier` (`lib/actions/autoscuole-fascicolo.actions.ts`): «Dai il via» e via in blocco passano da `loadGoReadiness` → `DOSSIER_NOT_READY_MESSAGE`;
- `updateStudentPhase` (`lib/actions/autoscuole.actions.ts` ~9750): il cambio di fase con il cancello chiuso fa lo stesso controllo;
- interfaccia: scheda (`StudentFascicoloTab`, «Dai il via» spento se `!lead.complete`), testo «Il via si dà a fascicolo completo.» (`staff-view.ts`), sezione «Via in sospeso» senza via in «Da fare oggi» (`todo.ts`, `FascicoloTodoList`).

Si toglie il controllo in tutti e tre i punti. `loadGoReadiness` e `ready` restano: servono a ordinare e a dire «Fascicolo completo».

**Revoca: come si scrive.** Il cancello è `CompanyMember.dossierGate`, con `dossierApprovedAt` e `dossierApprovedById`. Togliere il via vuol dire:
- `dossierGate = pending_review`;
- `dossierApprovedAt` e `dossierApprovedById` vuoti (così il via successivo li riscrive);
- **migrazione additiva**, solo colonne nullable: `dossierRevokedAt`, `dossierRevokedById`, `dossierRevokeNote`. Servono per «Via tolto da Nome · data» nella scheda (regola «chi e quando») e perché l'app distingua «tolto» da «mai dato».

Cose che non si toccano:
- la fase: al via successivo resta la sua (`keepsPhaseOnApproval`);
- `enrolledAt` della pratica: è la data di iscrizione al registro e non si cancella;
- le guide già prenotate.

**Revoca e già iscritti (REG-872):**
- con la scelta `dossier` il cancello scritto `pending_review` vale, quindi la revoca funziona;
- con la scelta `skip` il fascicolo non è attivo per loro: la revoca non si propone (e il server la rifiuta);
- per chi si iscrive dopo l'accensione vale lo stesso schema.

**Chi:** gli stessi che oggi danno il via (`schoolContext`: titolare e segreteria). L'istruttore no. L'allievo vede solo l'effetto.

**Dove si vede (web):**
- **Scheda Fascicolo:**
  - card in alto «aspetta il via»: «Dai il via» sempre acceso; il testo dice cosa manca e che può entrare lo stesso;
  - allievo già dentro con qualcosa da fare o rimandato: la card resta quella di oggi («In attesa di …» / «Mancano …») con «Togli il via» come bottone secondario vero;
  - dopo la revoca, sotto: «Via tolto da Nome · data».
- **Da fare oggi:**
  - «Via in sospeso» diventa via possibile: le righe si selezionano per il via in blocco come quelle complete;
  - nelle righe «In attesa dell'allievo» di chi ha già il via c'è «Togli il via», con conferma.
- **Conferma:** il dialog nostro con nota facoltativa per l'allievo e CTA «Togli il via» con i tre puntini.
- Layout esatto con anteprime prima del codice (Fase 2).

**Notifiche (push e recupero, che passano dalla route delle notifiche dell'app):**
- via a fascicolo incompleto: stessa `fascicolo_approved`, con testo diverso e `data.incomplete: true`;
- revoca: kind nuovo `fascicolo_revoked`; il mobile deve gestirlo (overlay + inbox).

**Web, mobile, backend:**
- backend e web qui;
- mobile (home, card del fascicolo, schermata di blocco dopo la revoca, nuovo kind di notifica) alla chat del redesign, nella build nativa unica.

**Build vecchie dell'app:** i campi nuovi sono solo aggiunti e vengono ignorati. Dopo una revoca una build vecchia vede `gate: pending_review` e mostra l'attesa di conferma che c'è oggi: accettabile, niente si rompe.

**Cosa si riusa:** `approveDossier`, `awaitsApproval`, `withEffectiveGate`, `buildStaffFascicolo` (lead e `sentBack`), `GiveGoDialog`, `FascicoloLeadCard`, `FascicoloRowItem`, `notifyAutoscuolaUser`, il recupero delle notifiche del fascicolo (`lib/autoscuole/fascicolo/notifications.ts`), `loadAppDossier` per le voci dell'app.

## Contratto API per il mobile

`GET /api/autoscuole/me/fascicolo`: invariato per `enabled:false`. Con `enabled:true` restano `done`, `total`, `complete`, `items`, `gate`, `approvedAt` e si aggiunge:

```ts
access: {
  /** waiting_go = mai entrato; inside = ha il via; revoked = via tolto, bloccato */
  status: "waiting_go" | "inside" | "revoked";
  revokedAt: string | null;      // ISO
  revokedBy: string | null;      // nome di battesimo di chi l'ha tolto
  revokeNote: string | null;     // nota facoltativa della segreteria
};
/** Ciò che resta da fare all'allievo, ricavato dalle voci (sempre presente, anche con status inside). */
outstanding: {
  /** true = c'è almeno una voce in todo, redo o waiting */
  any: boolean;
  /** voci da completare, non rimandate: [{ key, title, field }] (field = primo campo da aprire) */
  todo: Array<{ key: AppDossierItemKey; title: string; field: string | null }>;
  /** voci rimandate dalla segreteria, anche i documenti in più: stessi campi di AppDossierRedo + key */
  redo: Array<AppDossierRedo & { key: AppDossierItemKey | `other:${string}` }>;
  /** aspettano qualcun altro (oggi solo la firma del genitore) */
  waiting: Array<{ key: AppDossierItemKey; title: string }>;
};
```

Le voci `review` (caricate e in mano alla segreteria) non sono in `outstanding`: all'allievo non tocca niente.
`outstanding` si calcola al momento, quindi non serve scrivere «dato a fascicolo incompleto»: se all'ingresso mancava qualcosa e poi l'ha completato, la home non deve più dirlo.

Push:
- `fascicolo_approved`: `data` = `{ companyId, approvedAt, incomplete: boolean }`;
  - incompleto: «Puoi entrare nell'app. Nel fascicolo manca ancora qualcosa: lo trovi in home.»;
- `fascicolo_revoked` (nuovo): `data` = `{ companyId, revokedAt, note: string | null }`;
  - testo: «L'autoscuola ha sospeso il tuo accesso: completa il fascicolo per rientrare.»;
  - id di recupero `fascicolo_revoked_<companyId>`.

(I testi delle push sono una proposta: li vede l'allievo, li approva Tiziano.)

## Fasi
1. **Backend:** via senza il controllo di completezza nelle tre strade; azione `revokeStudentDossierGo` (con conferma lato server: solo chi ha il via, solo a fascicolo attivo); migrazione additiva; `access` e `outstanding` nella route; push e recupero; test unit e integration.
2. **Anteprime web:**
   - scheda con «Dai il via» acceso a fascicolo incompleto, con «Togli il via» e con «Via tolto da …»;
   - «Da fare oggi» con via in blocco e «Togli il via»;
   - dialog di conferma;
   - anche la schermata di oggi con le X su ciò che cambia;
   - poi stop per l'ok.
3. **Web + blocco lato server:** implementazione 1:1 delle anteprime approvate con le risposte del 17/12 sera, a 390/768/1280; il server rifiuta le nuove azioni dell'allievo con l'app bloccata (codice d'errore nel contratto API); poi catture solo delle schermate cambiate.
4. **Chiusura:** doc (feature doc, INDEX, impact map, `fascicolo-web.md`, `allievi-gia-iscritti.md`), nota per la chat mobile col contratto, QA Playwright, merge di `origin/staging`, ship su staging (+ `migrate:staging`). Produzione solo con l'ok di Tiziano.

## Stima
- Fase 1: mezza giornata abbondante (la parte più delicata sono i test sul cancello ricavato).
- Fase 2: mezza giornata.
- Fase 3: mezza giornata, una giornata scarsa.
- Fase 4: mezza giornata.

In tutto circa 2–2,5 giornate di lavoro, più le attese per gli ok.

## Domande per Tiziano
1. **Il via dopo una revoca:** vale la stessa regola nuova (si può ridare anche a fascicolo incompleto) oppure, dopo una revoca, solo a fascicolo completo? Proposta: stessa regola, decide la segreteria.
2. **Nota della revoca:** la segreteria può scrivere una riga all'allievo (facoltativa) che l'app mostra nella schermata di blocco? Proposta: sì, facoltativa.
3. **Guide già prenotate di chi perde il via:** restano (proposta) o si cancellano? Oggi il server non blocca le prenotazioni col cancello chiuso: le blocca solo l'app che non fa entrare.
4. **Testi delle due push** (sopra): vanno bene?

## Risposte di Tiziano (17/12)
1. Dopo una revoca il via si ridà anche a fascicolo incompleto.
2. Nota facoltativa sulla revoca, mostrata nella schermata di blocco.
3. Le guide già prenotate restano.
4. Testi delle push approvati. Il titolo della push di revoca («Accesso sospeso») è da confermare.

## Risposte di Tiziano sulle anteprime (17/12, sera)
1. «Togli il via» si chiama **«Blocca app»** ovunque: bottone, dialog «Blocca l'app ad Anna», riga dopo la revoca «App bloccata da Marta · 17 dicembre», testi coerenti. Push «Accesso sospeso» invariata (titolo confermato).
2. «Da fare oggi»: **niente via agli incompleti**. La card resta solo per i completi con «Dai il via a tutti»; gli incompleti stanno nella loro sezione con cosa manca, senza bottone né caselle, la riga apre il fascicolo. Il via a un incompleto si dà solo dalla sua scheda (anteprima 01). Il dialog 07 non serve.
3. Dialog approvati, con la nuova dicitura.
4. «Blocca app» solo se manca o è rimandato qualcosa, non a fascicolo completo.
5. (Hiro, chiesto dalla chat mobile) Il server **rifiuta le nuove azioni dell'allievo con l'app bloccata** (prenotazioni guide e simili); le guide già prenotate restano. Codice d'errore nel contratto API.

## Stato
- **Fatto:**
  - worktree, `.env*` in symlink relativi, `pnpm install`; analisi e risposte di Tiziano;
  - **Fase 1** (backend):
    - via senza controllo di completezza in `approveStudentsDossier` (singolo e in blocco) e `updateStudentPhase`; push `fascicolo_approved` con `incomplete` e testo apposta; `DOSSIER_NOT_READY_MESSAGE` tolto;
    - migrazione additiva `20261218010000_reg981_dossier_revoke` (`dossierRevokedAt`, `dossierRevokedById`, `dossierRevokeNote` su `CompanyMember`), applicata al DB dev con `db execute` + `migrate resolve` (il DB dev ha la deriva nota `rinnovo_patenti`: mai `migrate dev`);
    - `revokeDossier` (`gate.ts`) e `revokeStudentDossierGo` (azione), push `fascicolo_revoked`, recupero nell'elenco notifiche;
    - `access.ts` (puro): `dossierAccessStatus`, `dossierOutstanding`; route dell'app con `access` e `outstanding`;
    - vista della segreteria: `canRevoke`, `revoked`; «Da fare oggi»: `sentBack[].canRevoke`;
    - costanti del cancello spostate in `gate-phase.ts` (puro), riesportate da `gate.ts`;
    - test: `reg981-go-and-revoke` (al posto di `reg965-go-refusal`), `fascicolo-access`, `fascicolo-route-status`, `fascicolo-staff`, `fascicolo-notifications`. Unit 2176/2176 (`portal-variant` va in timeout sotto carico, da solo passa), integration 275/275, tsc e eslint puliti;
    - doc corretti dove descrivevano il rifiuto: `fascicolo-web.md`, `student-phase.md`, `impact-map.md`, `allievi-gia-iscritti.md`;
    - contratto per il mobile: `plans/gestionale/reg-981-contratto-api.md`.
  - **Fase 2** (anteprime): 24 catture in `/tmp/hiro-anteprime/reg-981/` (00–10), approvate da Tiziano il 17/12 sera con le modifiche sopra (variante B «Da fare oggi» senza via agli incompleti, «Blocca app»).
  - **Fase 3** (web + blocco lato server):
    - `staff-view.ts`: testo della card del via a fascicolo incompleto («Con il via entra nell'app e li carica / completa il fascicolo da lì»), `canRevoke` solo con qualcosa che manca o è rimandato, `revokedLine` («App bloccata da Marta · 17 dicembre»), `goNote` per il dialog, `studentFirstName`;
    - `StudentFascicoloTab`: «Dai il via» sempre acceso, «Blocca app» secondario, riga «App bloccata da …» con la nota (nuovo `footer` di `FascicoloLeadCard`);
    - `BlockAppDialog` (nuovo): «Blocca l'app ad Anna», nota facoltativa (300), LoadingDots; testo senza pronome («finché non ridai il via») perché il genere dell'allievo non si conosce;
    - `FascicoloTodoList`: «Blocca app» da computer nelle righe «In attesa dell'allievo» (una volta per allievo), a 390 px la riga apre il fascicolo; il via in blocco resta solo per i completi;
    - `GiveGoDialog`: per un allievo solo a fascicolo incompleto dice cosa manca;
    - server: `revokeStudentDossierGo` rifiuta a fascicolo completo (`hasSomethingOutstanding`); `app-block.ts` con `isStudentAppBlocked` e il codice `APP_BLOCKED` su prenotazione, slot e giorni prenotabili, posto liberato, scambio accettato, posto in guida di gruppo;
    - contratto API §6 (`APP_BLOCKED`) per la chat mobile;
    - test: unit 2178/2178, integration 282/282 (nuovo `reg981-app-blocked`), tsc e eslint puliti;
    - catture nuove 11–15 (computer e 390), con i componenti veri e dati simulati.
  - **Fase 4** (17/12 sera, ok di Tiziano alle catture 11–15 e via a staging e produzione):
    - decisioni: testo di `APP_BLOCKED` approvato così; con l'app bloccata si fermano **anche i quiz**: avvio (libero, scheda, scheda d'esame) e risposte in `quiz-service.ts` (app e sala quiz), più l'accesso in sala col codice quiz (`loginWithQuizCode`); restano leggibili risultati, statistiche e teoria; test `reg981-quiz-blocked`; contratto API §6 aggiornato;
    - doc: `fascicolo-web.md`, `sala-quiz.md`, `allievi-gia-iscritti.md` (il via a incompleto), INDEX, impact map (blocco su guide e quiz, contratto verso il mobile);
    - unit 2183/2183, integration 282/282, tsc ed eslint puliti;
    - merge di `origin/staging`, push ff su `staging`, `migrate:staging` (20261218010000) fatto;
    - QA Playwright in sola lettura su staging (Autoscuola Reglo) a 1280/768/390: «Blocca app» su Aurora Costa (ha il via, voci da confermare), «Dai il via» su Giulia Prova (aspetta il via), niente scroll orizzontale. Catture in `/tmp/hiro-anteprime/reg-981-qa/`.
  - **Produzione (17/12 sera)**: `migrate:prod` (20261218010000, solo colonne nuove), poi su `main` i soli commit REG-981 in cherry-pick (`6ab93422`), deploy READY e impronta dei chunk di /it/sign-in uguale tra app.reglo.it e l'URL del deploy; `trigger:deploy:prod` non serve (i job non usano i file toccati). Staging riallineato con un merge di main.
  - Verifica in prod in sola lettura su Autoscuola Reglo (titolare): scheda di Fabrizio Ciccarelli con «Dai il via», niente «Blocca app» (nessun allievo ha ancora il via), 1280 e 390 senza scroll orizzontale. Catture in `/tmp/hiro-anteprime/reg-981-prod/`. Backoffice: accesso rifiutato con la password della web app, card non vista.
- **In corso:** niente. Lato mobile lo fa la chat «Redesign UI mobile v2» col contratto API.
- **Prossimo passo:** nessuno su REG-981 web.
- **Da far decidere a Tiziano:** niente su REG-981.
- **Decisioni:**
  - regola fissa, niente impostazione;
  - `outstanding` calcolato al momento, non salvato;
  - revoca con migrazione additiva;
  - `incomplete` solo nella push (nel recupero no: vale `outstanding`);
  - revoca solo a chi ha il via e il fascicolo attivo (anche `dossierGate` null ma dentro);
  - Teoria via cambio fase: resta il controllo delle licenze quiz, che non c'entra.
- **File toccati (Fase 1):**
  - `prisma/schema.prisma`, `prisma/migrations/20261218010000_reg981_dossier_revoke/`;
  - `lib/autoscuole/fascicolo/{access.ts (nuovo), gate.ts, gate-phase.ts, notifications.ts, staff-rows.ts, staff-view.ts, todo.ts}`;
  - `lib/actions/autoscuole-fascicolo.actions.ts`, `lib/actions/autoscuole.actions.ts`;
  - `app/api/autoscuole/me/fascicolo/route.ts`, `app/api/autoscuole/notifications/route.ts`;
  - test e doc elencati sopra.
