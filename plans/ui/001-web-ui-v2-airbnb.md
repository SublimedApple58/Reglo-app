# Piano UI 001 — Web app v2 «Airbnb» (lime brand)

Brief: `/tmp/hiro-anteprime/web-v2/brief.md` (notte 20/12/2026). Worktree `reglo-worktrees/web-v2`, branch `feat/web-ui-v2` da `origin/staging`. Fino a STAGING, mai prod.

## Obiettivo
Tutta la web app delle autoscuole (user/autoscuole, select-company, genitore, invite, sign-in/up) in stile Airbnb 1:1 col lime come brand, come l'app mobile v2. Fluidità prima di tutto, nessuna funzione persa. Esclusi backoffice, investor, admin. Aula e sala quiz = riferimento.

## Leva
65k righe in `components/pages/Autoscuole`: non si riscrive a mano tutto. Si cambia il linguaggio alla radice (token CSS: ombre «clay» → piatte Airbnb, radius unico 12, brand lime unico) e nei componenti comuni; poi codemod mirati (pesi, colori sparsi, capsule) e ritocchi a mano area per area.

## Fasi
1. **Fondamenta**: token (brand lime unico + tinte, radius 12, ombre piatte, tipografia regolare), Button, Input/Textarea, Select, Dialog/AlertDialog, Drawer/Sheet, Menu, Segmented, Pill filtro, Skeleton, Tabella/righe, stato vuoto.
2. **Shell**: header/tab bar, menu utente, notifiche, select-company.
3. **Agenda** e sezioni principali (home/area personale).
4. **Allievi** e dettagli (drawer allievo e tutto ciò che apre).
5. **Istruttori, veicoli, altre sezioni** (disponibilità, pagamenti, ore guida, scadenze, comunicazioni, assistenza, documenti, Road, voice, cases).
6. **Impostazioni** stile «Account» Airbnb, tutte le sotto-sezioni.
7. **Accesso**: sign-in/sign-up/reset, invite, genitore.
8. **Rifinitura e coerenza** + ship staging finale e riepilogo.

Ship su staging dopo le fasi 2, 4, 6, 8 (fetch+merge origin/staging, typecheck/lint/unit, push ff `HEAD:staging`, deploy READY, prova Playwright).

## Stato
- **Fatto**: Fase 1 (fondamenta). Token in `globals.css`: `--radius` 12 unico (md…3xl tutti 12), `--brand` lime + `--brand-on/-soft/-edge` calcolati con `oklch(from …)`, classi Tailwind `bg-brand`, `text-brand-on`…; ombre `--shadow-clay-*` rese piatte (filo 1px / ombra overlay Airbnb); pesi 700→600. Componenti: Button (primaria #222, `brand` lime, secondaria #F2F2F2, outline filo), SegmentedControl unico trascinabile (SegmentedPill e DragSegmented sono alias), ToggleChip filtro, Input/Textarea/Select/DatePicker/TimePicker (h-48, testo 16 regolare, filo #B0B0B0, focus 2px nero), Dialog (testata centrata con filo, X nuda, piede con filo), AlertDialog, Dropdown/Select menu (raggio 12, voci 40px, hover #F7F7F7), Sheet/Drawer, Checkbox 22, interruttore piatto, Tabella senza maiuscole, stati vuoti senza tondi, calendario con «oggi» lime, avatar neutri. Codemod sulle cartelle in scope: #111/#1e1e1e→#222, via grigi bluastri e crema, font-bold→semibold.
- **Fatto Fase 2 (shell)**: header bianco con filo #EBEBEB; tab attiva con riga nera #222, hover riga grigia e testo scuro; campanella con badge lime pieno e numero nero senza bordo (indicazione di Hiro); popover notifiche raggio 12, ombra dropdown, icone neutre (via ambra, verde e rosso), pallino non letto lime; menu utente e switcher senza navy, senza rosso e senza etichetta maiuscola, voci a peso regolare, pallino «Novità» più recente lime; select-company rifatta a righe Airbnb (avatar, nome, ruolo grigio, chevron, tre puntini); navy tolto anche da FeedbackDialog e NovitaDialog. Test `student-lessons-ui` allineati a #222. **Ship staging fatto** (push ff d54914ca, Vercel success, lint 0 errori, 2808 unit verdi; nessuna migrazione).
- **Fatto Fase 3 (Agenda e area personale)**: niente contatori sotto il titolo Agenda; strumenti secondari (legenda, visualizzazione, stampa, schermo intero, altezza righe) in un menu «…» (Visualizzazione resta popover ancorato al «…»); «Oggi» bottone secondario con filo #222, disabilitato grigio se oggi è a schermo; linea dell'ora lime 2px + pallino lime nel margine, orario #222 centrato sulla linea; testate giorni senza maiuscole («Lun»), oggi = cerchio lime con testo `--brand-on`; via fondi crema/grigi (oggi, festivi, weekend, margine orari); avatar istruttori neutri #222; via etichette maiuscole e pillole moto nei blocchi, legenda ed evento; popover Visualizzazione con SegmentedPill unico e scelte giorni a raggio 12. Area personale: profilo a righe Airbnb (etichetta #222, valore grigio, filo), avatar #222, via riga di servizio sotto il nome; documenti a righe uniformi; abbonamento con 3D in quadratino #F7F7F7, importi a peso regolare; «Fatto» raggio 12. Lint 0 errori; unit 2807/2808 (portal-variant: timeout sotto carico, da solo verde). Commit d0360b2e, 37d162a4 + Visualizzazione. **Nessuno ship** (Hiro: non finché non lo dice).
- **In corso**: — (in attesa del via di Hiro per la Fase 4)
- **Prossimo passo**: Fase 4 — Allievi e dettagli, applicando note-hiro (via «Ore di guida» sotto le ore, niente colonne di trattini, icona app bloccata a linea grigia, riga intera cliccabile senza «Dettaglio»). Dopo la Fase 4: ship staging solo col via di Hiro.
- **Decisioni**:
  - Testo/icone sopra il lime = verde scuro `--brand-on` (#3D5A0B), come mobile DS §1.1.0 e Aula (il lime non tocca il nero).
  - Brand = `--brand` (#C8F169) unico; tinte derivate con `oklch(from var(--brand) …)`.
  - Nomi `--shadow-clay-*` tenuti ma valori piatti: ~200 punti passano allo stile Airbnb senza toccarli.
  - Raggio unico 12px; tondi solo avatar, giorni del calendario e hover delle icone-bottone (come Airbnb).
  - Selezione (chip accese, giorno scelto) NERA come Airbnb; lime per «oggi», badge, voce attiva puntuale.
  - X dei dialog a destra (a sinistra si scontrerebbe coi titoli allineati a sinistra già esistenti).
- **Regole di lavoro (Tiziano/Hiro, 20/12)**: commit piccoli e frequenti, così il lavoro si può fermare in ogni momento. Alla parola «chiudi»: commit, ship su staging di quello che c'è (deploy verificato READY), poi fermarsi. Limite settimanale al 79%: economia di tempo e token. A fine fase si scrivono le catture HIRO_SHOT e HIRO_FASE_FATTA, poi ci si ferma ad aspettare il via.
- **Strumenti locali**: dev `:3637` (`.env.dev`), sessione `tests/e2e/.auth/owner.json` (`npx playwright test --project=setup`), catture `node scripts/shot-v2.mjs out.png /it/... [w h click...]` (escluso da git). Con dev appena ricompilato mettere `wait:5000` prima dei clic (sennò escono scheletro o pagina bianca). Disco del Mac quasi pieno il 20/12: niente file grossi in /tmp (build, video, log enormi).
- **File toccati (fase 3)**: `components/pages/Autoscuole/AutoscuoleAgendaPage.tsx`, `AutoscuoleAreaPersonalePage.tsx`.
- **File toccati (fase 2)**: `components/Layout/AutoscuoleShell.tsx`, `OwnerNotificationsBell.tsx`, `FeedbackDialog.tsx`, `NovitaDialog.tsx`, `components/pages/Autoscuole/AutoscuoleNav.tsx`, `components/pages/CompanySelect/CompanySelectPage.tsx`, `tests/unit/autoscuole/student-lessons-ui.test.ts`.
- **File toccati (fase 1)**: `assets/styles/globals.css`, `components/ui/*` (button, segmented-control, segmented-pill, drag-segmented, toggle-chip, input, textarea, select, date-picker, time-picker, dialog, alert-dialog, dropdown-menu, sheet, drawer, checkbox, inline-toggle, table, page-states, page-header, badge, expanding-search, resource-card, stat-metric, success-overlay, color-swatch-picker, skeleton), `student-detail-ui.tsx` (avatar), codemod colori/pesi su ~107 file.
