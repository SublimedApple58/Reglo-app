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
- **Fatto**: ricognizione, worktree, piano.
- **In corso**: Fase 1.
- **Prossimo passo**: token in `assets/styles/globals.css` + `components/ui/button.tsx`.
- **Decisioni**:
  - Testo/icone sopra il lime = verde scuro `--brand-on` (#3D5A0B), come mobile DS §1.1.0 e Aula (il lime non tocca il nero).
  - Brand = `--brand` (#C8F169) unico; `--brand-soft/-edge/-on` derivati con `color-mix` da lì.
  - Le ombre `--shadow-clay-*` restano come nomi ma diventano piatte (filo 1px / ombra Airbnb): così tutte le pagine passano allo stile piatto senza toccare 190 punti.
  - Radius unico 12px (`--radius-ui`), avatar tondi.
- **File toccati**: (in aggiornamento)
