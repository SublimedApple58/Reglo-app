# 005 — Giro finale UI v2: scheda allievo, filtri, Road

Richiesta di Tiziano (20/12/2026), ramo `feat/web-ui-v2`. Priorità: fluidità, poi esperienza, poi Airbnb.

## Obiettivo
1. **Dettaglio allievo**: la card in alto (avatar grande, nome, colonna Ore di guida / Guide / Pratica) diventa ariosa e calma: niente scatola stretta, gerarchia chiara, numeri come righe discrete o riepilogo leggero (profilo Airbnb senza card claustrofobica).
2. **Filtri**: i filtri dell'Agenda v3 tornano simili a quelli di produzione (`origin/main`, `filters/ToolbarFilters.tsx`: bottone → elenco dei filtri → dialog a caselle), ripuliti nello stile v2. In Allievi i filtri passano da pannello laterale a DIALOG con lo stesso stile, in un componente condiviso.
3. **Road** (sezione della web app) rifatta v2 come le altre, nessuna funzione persa.

4. **Pannelli laterali**: tutti i drawer dell'app si chiudono anche con un clic fuori (componente unico).
5. **Icone 3D nuove**: Road, «Quiz in aula» (aula con lavagna/banchi e schermo dei quiz), «Documenti». Generate su Gemini (abbonamento, mai API) con il metodo del design system, reference vere di Airbnb; PNG trasparenti anche per il mobile.

## Fasi
**Cambio di piano di Tiziano (20/12/2026): niente tavole né anteprime, implementazione diretta e tutto su staging appena pronto; lui controlla dopo.**
1. Scheda allievo ariosa (1) + pannelli che si chiudono con clic fuori (4).
2. Filtri condivisi: Agenda v3 come prod ripuliti, Allievi in dialog (2).
3. Road v2 (3).
4. Icone 3D (5).
5. Merge origin/staging, ship su staging, deploy verificato.

## Stato
- **Fatto**: fase 1 (scheda allievo senza card stretta, b77fe6ba; pannelli laterali chiusi col clic fuori nel `SidePanel` del kit, provato headless) · fase 2 (filtri condivisi `agenda-v3/filter-menu.tsx` in Agenda e Allievi, ff7fbe6c; doc a53a9c48).
- **In corso**: fase 3 Road v2 (agente), fase 4 icone 3D su Gemini (agente).
- **Prossimo passo**: rivedere e committare Road e i PNG (anche `public/images/3d/contatti-telefono-3d.png`, già referenziato da `StudentProfile.tsx`), poi tsc + lint, `git fetch && git merge origin/staging`, push `HEAD:staging` e `HEAD:feat/web-ui-v2`, verifica Vercel.
- **Decisioni**: filtri come prod (menu → dialog per filtro, CTA «Mostra N» contata sulla bozza); la Vista dell'Agenda (settimana, giorni, orario) è una voce del menu con «Applica»; «Contatti e accesso» tiene il vecchio cellulare (`contatti-telefono-3d.png`) perché «Quiz in aula» cambia immagine; clic fuori non chiude se il clic apre altro nel pannello o cade in menu/dialog sopra.
- **File toccati**: `components/agenda-v3/{kit.tsx,filter-menu.tsx,toolbar.tsx,AgendaV3Page.tsx,agenda.module.css}`, `components/students-v2/{StudentProfile.tsx,AffiliateProfile.tsx,profile.module.css,panels.tsx,StudentsV2Page.tsx}`, `docs/features/{agenda-v3,allievi-v2}.md`.
