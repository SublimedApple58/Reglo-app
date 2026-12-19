# 009 — QA finale Aula: correzioni delle scene (argomenti 1-24)

Obiettivo: sistemare i difetti del QA finale su staging (`/tmp/hiro-anteprime/aula-lezioni/qa-finale/elenco.md`) che toccano Reglo Aula fase 7: i bloccanti e tutta la sezione «Da sistemare — per argomento». Si lavora solo nei dati delle scene (`lib/aula/scene-data-NN.ts`) e nei testi (`content/aula-lezioni/chNN.json`), con contenuti fedeli alle figure del ministero e al codice della strada.

Fuori perimetro, ci pensa «Reglo full stack»: il motore delle scene, i componenti, le miniature (`topic-covers`) e i difetti generali 1-5.
Eccezione già concordata: il pannello ↑ del divieto di sosta (ch10) si disegna in `SignGlyph` di `Scene.tsx`, perché è il disegno del segnale.

Un solo ship alla fine, dopo il via di Hiro. Catture prima|dopo a scena ferma, a 1440, in `/tmp/hiro-anteprime/aula-lezioni/qa-fix/`.

## Fasi
1. Bloccanti: ch10 pannello ↑; ch14 tram (passo 5 e «Riguarda» sotto il bordo, anche ch12 2/12 e ch14 8-9/12); ch04 7/15 cerchio blu d'obbligo; ch06 9/17 = ch08 4/18 freccia «dritto» a T; ch20 8/17 rimorchio (B fino a 750 kg / B96 / BE, la BE si accende).
2. Per argomento, ch01-ch13.
3. Per argomento, ch14-ch24.
4. Catture prima|dopo, test, HIRO_PRONTO_SHIP; ship al via.

## Stato
- Fatto (fasi 1-3, nei dati e nei testi):
  - Bloccanti:
    - ch10: pannello d'inizio ↑ (figura 128).
    - ch14 642 e 651, ch12 2/12: testi dei passi più corti, perché passo 5 e «Riguarda» stiano nella pagina.
    - ch04: scena nuova «104» col cerchio blu d'obbligo.
    - ch06 = ch08: incrocio a quattro bracci, così la freccia «diritto» porta a una strada.
    - ch20: rimorchio coerente col CdS art. 116 (750 kg; insieme entro 3.500 kg con la B; fino a 4.250 kg prova e codice 96; oltre, BE).
  - Per argomento, ch01-ch08:
    - ch01: auto nella corsia di destra e nomi dentro le parti; corsie laterali parallele col raccordo.
    - ch02: il treno si ferma in vista oltre la strada (008, 02-binari).
    - ch06: sorpasso e rientro in vista; il camion resta dietro.
    - ch07: didascalia della figura 154.
    - ch08: testo senza «freccia della tua meta».
  - Per argomento, ch09-ch17:
    - ch09: sorpasso del veicolo operativo in vista.
    - ch11: pallone e bambino restano in carreggiata.
    - ch13: schede «Guida»; le auto dei passi 6, 12 e 14 restano in vista.
    - ch15: dosso disegnato sulla strada.
    - ch16: il divieto vicino all'incrocio non è più lime; scheda «Passaggi pedonali».
    - ch17: pillola «Accelerazione».
  - Per argomento, ch20-ch24:
    - ch20 14/17: scena «20-punti-slide» con la patente intera (la miniatura non cambia).
    - ch21: auto nera nella neve e nella nebbia.
    - ch22: pillola «Garza pulita» spostata.
    - ch23: quadro iniziale coi documenti già accesi.
    - ch24: il fumo è della nostra auto.
  - `endStopped` sulle scene che ora finiscono coi veicoli in vista.
- Fatto, fase 4:
  - Catture prima|dopo in `/tmp/hiro-anteprime/aula-lezioni/qa-fix/` (40 file), ricontrollate a occhio.
  - Typecheck e lint puliti. Test unit: 2574 su 2575; fallisce solo portal-variant, che rilanciato da solo passa 7/7.
- Fatto, ship su staging (19/12):
  - f6609dd3 pushato su staging (fast-forward: `ship:staging` si ferma perché staging è aperto in un altro worktree).
  - Deploy Vercel riuscito; ch10 e ch14 controllati a 1440 su staging.
- In corso: niente.
- Prossimo passo: produzione solo al via di Hiro; i punti per «Reglo full stack» sono qui sopra.
- Da girare a «Reglo full stack», perché stanno nel motore o nei componenti:
  - ch14 8/12: il riquadro della figura copre il triangolo di P (l'angolo lo sceglie `emptyCorner`). Il triangolo a lato è disegnato con la punta verso l'incrocio, mentre nella figura 648 punta verso chi arriva.
  - ch14 7/12: la moto M sparisce sotto il cerchio della lettera.
  - ch18 10/17: i pallini delle frecce sono piccoli.
  - ch21 11/16: la portiera non ha un disegno che si apre.
  - ch22 12-13/15: la mano e il semiseduto del disegno `patient`.
- Decisioni:
  - Il taglio di «Riguarda» si risolve nei testi, non con lo scorrimento automatico del componente.
  - Il 154 resta: è la figura che il ministero usa per le domande sul giallo lampeggiante. Cambia solo la didascalia.
  - 21-neve è anche la miniatura di «Pneumatici»: l'auto ora è nera (effetto collaterale, la rende più leggibile).
- File toccati:
  - Motore e componenti: `components/aula-v2/Scene.tsx` (solo il disegno sosta-inizio).
  - Scene: `lib/aula/scene-data-{1,2,2-road,4,6,8,10,11,12,13,14,15,16,17,20,21,22,23,24,pass2}.ts`.
  - Testi: `content/aula-lezioni/ch{04,07,13,16,20}.json`.
