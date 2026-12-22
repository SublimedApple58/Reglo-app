# 006 — Web app = specchio dell'app mobile v2

Brief: `/tmp/hiro-anteprime/web-specchio/brief.md` (22/12/2026, Tiziano non reperibile: piena autonomia).
Worktree `reglo-worktrees/web-specchio`, branch `feat/web-specchio-mobile` da `origin/staging`. Pubblicazioni a blocchi su STAGING, MAI produzione.

## Obiettivo
La web app delle autoscuole deve sembrare lo stesso prodotto dell'app mobile v2 (modello: app allievo — teoria, quiz, guide, home, profilo): stessi token (colori, tipografia, raggi, ombre, spazi, movimento), stesse icone (set a linea del mobile + stesse icone 3D), stessi componenti (bottoni, card, righe, riga-card, skeleton, stati vuoti, fogli → dialog/drawer). Priorità: fluidità → esperienza → design. Agenda: solo ritocchi di coerenza.

## Ricognizione (22/12)
- Già allineato dalla v2 web (piani 001–005): Figtree, lime `--brand` unico con tinte calcolate, #222, Button piatto (48, raggio 12, puntini), segmentato unico trascinabile, X nuda, skeleton unico `skeleton-v2.tsx` con `SkeletonSwap`, dialog/drawer con testata e filo.
- Differenze col mobile (`reglo-mobile/src/theme/v2.ts`, DS §1–2):
  - **Raggi**: web tutto 12; mobile card/righe-card/foto 20, protagonista 24, piccoli (CTA, campi, miniature) 12.
  - **Ombre**: web card piatte (filo inset #ddd); mobile `card` morbida (filo 0/0/1 α.035 + 0/6/24 α.11), `float`, `fab`, `thumb`.
  - **Tipografia**: web misure sparse (15, 16, 18…); mobile scala `V2_TYPE` (largeTitle 29.5/700, title 25/600, sectionTitle 18/600, body 16/400, rowTitle 16/600, meta 14, footnote 13…).
  - **Colori**: mancano come token ink2 #6A6A6A, ink3 #929292, inkOff #B0B0B0, fill #F2F2F2, line #EBEBEB, lineStrong #DDDDDD, danger #C13515 (oggi esadecimali sparsi).
  - **Icone**: web @tabler/icons-react in 127 file; mobile `LineIcon` (set nostro, tratto 1,6) + Ionicons outline per i comandi. Icone 3D: mobile `assets/icons3d-ai/` (≈32 concetti @1x/2x/3x), web `public/images/3d|nav|settings` (set parziale, alcune diverse).
  - **Movimento**: mobile curva unica `cubic-bezier(0.2,0,0,1)`, press 160, fade 200, enter 280 con cascata 50 ms da scala 0,95.
  - **Componenti mancanti sul web**: Card a toni (hero/white/fill/outline), RowCard (miniatura 3D in quadratino), ListRow/ListSection (riga 72 con icona 24), EmptyState/Moment (3D 170 al centro), Skeleton a forme (SkRow ecc.).

## Fasi
1. **Fondamenta**: token v2 in `globals.css` + Tailwind (colori, raggi, ombre, tipografia, movimento); `LineIcon` portato 1:1; icone 3D del mobile copiate in `public/images/v2/`; componenti base allineati o nuovi (Card, RowCard, ListRow/ListSection, Skeleton a forme, EmptyState/Moment, Button taglie, Dialog/Drawer come FormSheet); doc del design system web. Ship staging.
2. **Shell + area personale / home**: header, menu, notifiche, area personale col linguaggio del Profilo mobile. Ship staging.
3. **Allievi + dettaglio allievo** (teoria, quiz, guide come l'app allievo) e tutto ciò che apre. Ship staging.
4. **Istruttori, veicoli, disponibilità, ore guida, comunicazioni, Road, assistenza**. Ship staging.
5. **Impostazioni** e sotto-sezioni (stile Profilo/«Tu» mobile). Ship staging.
6. **Accesso e pagine esterne**: sign-in/up, reset, invito, select-company, genitore. Ship staging.
7. **Agenda**: solo ritocchi di coerenza (icone, ombre, tipografia, pannelli), fix Robatto intatti. Ship staging.
8. **Rifinitura** (giro su tutte le pagine a 1440, coerenza, doc) e ship finale.

## Stato
- **Fatto**: ricognizione, piano.
- **In corso**: Fase 1 (fondamenta).
- **Prossimo passo**: token v2 in `assets/styles/globals.css` e `tailwind.config.ts`, poi `components/ui/line-icon.tsx`.
- **Decisioni**:
  - Raggi come il mobile: `--radius` resta 12 (controlli, CTA, campi, miniature); nuovi `--radius-card` 20 (card, righe-card, pannelli, dialog) e `--radius-hero` 24 (protagonista, card a filo nei fogli).
  - Ombre: i nomi `--shadow-card*` passano ai valori `V2_SHADOW.card`; aggiunti `--shadow-float`, `--shadow-fab`, `--shadow-thumb`.
  - Icone: il set a linea del mobile (`LineIcon`) portato identico in `components/ui/line-icon.tsx`; Tabler resta per i comandi senza equivalente, con tratto 1,6 come il mobile.
  - Icone 3D: si copiano i file del mobile (stesso set), niente icone nuove.
- **File toccati**: `plans/ui/006-web-specchio-mobile.md`.
