# REG-975 bis — Sala quiz: banco su staging, schede rigenerabili, codice quiz personale

Dopo la prova di Tiziano su staging (16/12/2026). Il mobile non si tocca: le modifiche che servirebbero lì sono elencate a parte e le gira Hiro a un'altra chat.

## Ricognizione

- **Perché sulla postazione non funziona niente**: sul DB di staging il banco quiz non c'è. Contiene solo il capitolo «999 Demo Aula (V/F)» con 6 domande e 0 schede. Dev e produzione hanno 25 capitoli, 7165 domande e 312 schede (252 per argomento e 60 d'esame).
  - Le due sessioni avviate dalla postazione su staging (simulazione ed esercitazione) hanno 0 domande.
  - Il generatore pesca solo dai capitoli 1–25.
- **L'ipotesi di Tiziano** («le schede le generiamo noi, per gli anonimi non esistono») è vera solo in parte:
  - Oggi le schede **non** sono per allievo. Sono un unico insieme globale, uguale per tutti gli allievi e tutte le autoscuole, creato una volta da `scripts/quiz-schede-seed.ts` (tabella `QuizScheda`, senza autoscuola né allievo).
  - App e postazione leggono le stesse schede, quindi anche l'anonimo le vede.
  - Simulazione ed esercitazione non usano schede: pescano a caso dal banco, 2 domande per capitolo 1–10 e 1 da 10 capitoli fra l'11 e il 25.
- **Gli argomenti** sono la stessa tabella `QuizChapter` che l'app mostra in «Libreria Argomenti» e nelle schede, con gli stessi endpoint. Su staging si vede «Demo Aula» perché c'è solo quello. Non c'è nessuna differenza di codice.
- **Il difetto di codice vero**: con il banco vuoto il server crea sessioni a 0 domande e la pagina non reagisce.
- **Le immagini delle domande** stanno nello stesso bucket R2 (`reglo-assets`) per dev, staging e prod: caricando il banco su staging funzionano subito.
- **Identificativo dell'allievo**: oggi non ne esiste uno corto da riusare.
  - `User.id` è un UUID di 36 caratteri.
  - Il codice fiscale non sempre c'è ed è un dato personale.
  - Il telefono è quello che usiamo adesso.
- **Lato mobile**: il profilo dell'allievo è `src/screens/SettingsScreen.tsx` (tab «Profilo»). «Tu» oggi è la tab di istruttori e titolari (`MoreScreen.tsx`).

## Fasi

1. **Banco su staging e niente quiz vuoti**
   - Caricare su staging capitoli, spiegazioni, domande e le 312 schede con gli script esistenti. Sono solo aggiunte.
   - Il server rifiuta un quiz senza domande e la pagina mostra «I quiz non sono ancora disponibili».
   - Togliere le 2 sessioni vuote di staging.
2. **Codice quiz personale al posto del codice via SMS/email**
   - Codice per allievo e per autoscuola, creato quando riceve il posto quiz, rigenerabile dal titolare.
   - Postazione: un solo campo «Il tuo codice quiz».
   - Tab Quiz dell'allievo sul web: il codice con «Nuovo codice».
   - Via l'invio push/email.
3. **Schede rigenerabili**
   - Introdurre i «giri» di schede: il giro base di oggi, un giro per la sala quiz di ogni autoscuola, un giro per allievo.
   - Pulsante in Impostazioni › Sala quiz e nel tab Quiz dell'allievo.
4. **Verifica, catture, doc e staging**
   - e2e aggiornato, catture con HIRO_SHOT, doc.
   - merge di origin/staging, push su staging, migrazione, QA.

## Stato

- **Fatto**:
  - Ricognizione (16/12/2026).
  - Fase 1 (16/12/2026):
    - Banco caricato su staging con `scripts/quiz-seed.ts` e `scripts/quiz-schede-seed.ts`, lanciati dalla copia principale con `ts-node`, opzioni `module commonjs` e `moduleResolution node`. Su staging ora ci sono 7165 domande, 457 spiegazioni e 312 schede, come in prod.
    - Tolta la scheda di «Demo Aula» creata dallo script (il capitolo resta con le sue 6 domande, senza schede) e le 2 sessioni vuote.
    - `QUIZ_NOT_AVAILABLE` nel servizio (`c859bca4`).
    - Push su staging `ad724e51`.
    - Verifica Playwright su staging verde: 25 argomenti, 60 schede d'esame, «Inizia», esercitazione, 18 schede dell'argomento 1.
    - Dati della verifica tolti. La postazione di Tiziano su staging è rimasta.
  - Fase 2 (`03eb0cc6`): `CompanyMember.quizCode` (migrazione `20261216020000`, additiva, applicata a mano sul dev), accesso della postazione col codice (`POST accesso`, solo i tentativi sbagliati contano: 10 per postazione e 20 per IP ogni 15 minuti), sezione «Sala quiz» nel tab Quiz dell'allievo (solo OWNER), `quizCode` in `/api/mobile/me`. Via telefono, push ed email.
  - Fase 3 (`06081add`): giri di schede `QuizSchedaSet` + `QuizScheda.setId` (migrazione `20261216030000`, applicata a mano sul dev). **Non solo additiva**: ricrea i due indici unici delle schede allargati al giro (NULLS NOT DISTINCT), senza toccare dati. «Rigenera le schede» in Impostazioni › Sala quiz e nel tab Quiz dell'allievo, solo OWNER. La scheda in corso resta finché non è finita. App mobile invariata.
  - Fase 4 sul dev: e2e `sala-quiz.auth.spec.ts` verde (codice quiz minuscolo, codice sbagliato, scheda in corso che resta «Da finire» dopo la rigenerazione); typecheck e lint ok. Catture in `/tmp/hiro-anteprime/reg-975/sala-10a…13`. Dati di prova del dev tolti, server spenti.
  - Sezione «Indirizzo» rifatta (indirizzo senza «https://», «Copia» e «Apri», due righe con icona), su richiesta di Tiziano.
  - Staging (16/12/2026): push `727a53cc`, migrazioni `20261216020000` e `20261216030000` applicate con `pnpm migrate:staging`, deploy Ready, e2e verde su staging.reglo.it. Allieva di prova «Giulia Marchetti» (Autoscuola Reglo, posto quiz) lasciata per Tiziano; dati della prova tolti.
  - Correzioni dopo la prova di Tiziano (16/12/2026, sera):
    - Niente scroll della pagina in tutta la sala quiz: l'app sta in `100dvh`, testate e piedi fermi. La domanda si adatta all'altezza (immagine, testo e risposte misurati sul contenitore, `cqh`); una spiegazione lunga scorre solo nel suo riquadro. Nella domanda il piede c'è sempre (tranne all'esame), così «Avanti» non sposta niente. Elenchi più lunghi dello schermo (argomenti in home, 60 schede, correzioni del risultato) scorrono solo nella zona sotto la testata; nell'elenco schede titolo e comandi restano fermi.
    - Icone degli argomenti dell'app (già sul web in `public/images/3d/chapters/`, identiche byte per byte) in home, «Da migliorare», titolo delle schede di un argomento, testata della domanda e «Per argomento» del risultato.
    - Verifica Playwright a 1440×900, 1366×768, 1280×720 e con spiegazione lunga: altezza della pagina = altezza della finestra in tutte le schermate.
  - **Produzione (16/12/2026, sera, ok di Tiziano)**: migrazioni `20261216010000`, `020000`, `030000` applicate su prod (restore point Neon 18:54 UTC); push `77e9b57e` su `main` (= staging), deploy Vercel Ready, app.reglo.it serve la build nuova. Banco già completo in prod (7165 domande, 457 spiegazioni, 312 schede standard): nessuna generazione. Smoke in prod con postazione temporanea su Autoscuola Reglo (home con 25 icone, esercitazione, spiegazione; pagina = finestra a 1366×768), poi tolti postazione, sessione e codice: tabelle nuove a zero.
  - «margini.Va» (16/12/2026): veniva dal testo simulato a blocchi `<p>` della cattura sala-17, non dai dati (il banco usa solo `<br />`). Corretto lo stesso `hintParagraphs`: i blocchi vanno a capo come in `RenderHtml` dell'app (`d62377e4`, test unitario). Sul banco reale niente cambia, salvo gli spazi doppi in 63 spiegazioni. Staging e prod verificati sulla prima domanda di «Segnali di pericolo · Scheda 1», reale e simulata; dati di prova tolti. Main = staging = `d62377e4`. Metodo di prova in prod in `docs/features/sala-quiz.md`.
  - Spiegazioni sbagliate nel banco (es. «(928)», spiegazione che non c'entra): task separato di Hiro, non toccate.
- **In corso**: niente.
- **Prossimo passo**: modifica mobile (codice quiz nel profilo dell'allievo) a parte, solo su richiesta.
- **Decisioni** (16/12/2026):
  - «Demo Aula» su staging resta com'è (Hiro): niente schede per il capitolo 999.
  - Tiziano: «Rigenera le schede» e il codice quiz li vede **solo il titolare (OWNER)**, dalla web app; non il titolare-istruttore, non l'istruttore.
  - Tiziano: codice quiz di **6 caratteri, lettere e numeri**, senza ambigui (0/O, 1/I/L), indifferente a maiuscole e minuscole.
  - Tiziano: rigenerando, la scheda **in corso si lascia finire**; il nuovo giro vale dalla scheda dopo.
  - Hiro: i giri per allievo **non devono cambiare cosa vede oggi l'app mobile**; se lo cambiano, va detto prima.
  - Prima di staging: catture HIRO_SHOT ritagliate ed elenco esatto delle modifiche mobile.
  - Tiziano: niente scroll della pagina in nessuna schermata della sala quiz. Dove un elenco non può stare (25 argomenti, 60 schede) scorre solo la zona del contenuto, sotto la testata ferma.
- **File toccati**: questo piano; schema e due migrazioni; `lib/autoscuole/quiz-service.ts`, `quiz-schede-generator.ts`; `lib/sala-quiz/*`; `lib/actions/sala-quiz.actions.ts`; `lib/auth/rate-limit.ts`; `app/api/sala-quiz/[...path]/route.ts`, `app/api/mobile/me/route.ts`; `components/sala-quiz/*`; `StudentSalaQuizSection.tsx`, `StudentQuizPanel.tsx`, `SalaQuizSettingsPane.tsx`, `AutoscuoleStudentsPage.tsx`; `scripts/quiz-schede-seed.ts`; docs `sala-quiz.md`, `quiz-theory.md`; e2e.
