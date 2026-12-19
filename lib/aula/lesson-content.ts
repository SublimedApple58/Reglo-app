import { z } from "zod";

/**
 * Piano 008 — «lezione in aula»: una lezione per argomento, fatta SOLO di slide
 * (decisione 6: niente testo per il docente). File versionati in
 * `content/aula-lezioni/chNN.json`, uguali per tutte le autoscuole.
 *
 * Dalla fase 4 Aula li proietta (`lesson-registry.ts`, `live-presentation.ts`)
 * per gli argomenti in `AULA_LESSON_CHAPTERS`.
 *
 * Funzioni pure: lo script `scripts/aula-lezioni/gate.ts` aggiunge i controlli
 * che leggono file (fonti, figure) e il verificatore.
 */

/** Affermazione normativa con la sua fonte: sta nei dati, non a schermo. */
export const aulaClaimSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  text: z.string().trim().min(1).max(400),
  /** slug del file in content/quiz-theory/sources */
  source: z.string().min(1),
  ref: z.string().min(1).max(120),
  quote: z.string().min(1).max(1000),
});
export type AulaClaim = z.infer<typeof aulaClaimSchema>;

export const aulaFigureSchema = z.object({
  /** GIF del banco: quiz/images/NNN.gif */
  r2Key: z.string().regex(/^quiz\/images\/\d+\.gif$/),
  name: z.string().trim().min(1).max(80),
});

export const AULA_SLIDE_KINDS = ["cover", "concept", "family", "recap", "quiz"] as const;

export const aulaSlideSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/),
    kind: z.enum(AULA_SLIDE_KINDS),
    title: z.string().trim().min(1).max(60),
    /** Al massimo 2 righe a schermo… */
    text: z.string().trim().min(1).max(200).optional(),
    /** …oppure fino a 3 punti brevi. */
    points: z.array(z.string().trim().min(1).max(60)).min(1).max(3).optional(),
    /** La figura è la protagonista: fino a 4 segnali in fila. */
    figures: z.array(aulaFigureSchema).max(4).optional(),
    /** Scena animata di `lib/aula/scenes.ts` (chiave `scena:<id>` o `quiz/images/NNN.gif`). */
    scene: z.string().min(1).optional(),
    /**
     * Slide solo testo senza scena: fotogramma fermo di una scena del tema
     * accanto al testo (niente mezza slide vuota, nota di Tiziano 19/12).
     */
    aside: z.string().regex(/^scena:/).optional(),
    /** Passo della scena accanto da mostrare (assente: quello della miniatura). */
    asideStep: z.number().int().min(0).optional(),
    /** Codici ministeriali (argomenti del listato) spiegati da questa slide. */
    codes: z.array(z.string().regex(/^\d{5}$/)).optional(),
    /** Affermazioni (id in `claims`) che sostengono ciò che la slide dice. */
    claims: z.array(z.string()).optional(),
  })
  .refine((s) => !(s.text && s.points), { message: "testo oppure punti, non tutti e due" });
export type AulaSlide = z.infer<typeof aulaSlideSchema>;

export const aulaLessonSchema = z.object({
  chapterNumber: z.number().int().min(1).max(25),
  title: z.string().trim().min(1).max(80),
  generatedBy: z.string().optional(),
  slides: z.array(aulaSlideSchema).min(3).max(40),
  claims: z.array(aulaClaimSchema).min(1),
});
export type AulaLesson = z.infer<typeof aulaLessonSchema>;

/** Soglie di riferimento (oltre = avviso, non bocciatura). */
export const AULA_LIMITS = { slides: 20, screenWords: 20, titleWords: 6 } as const;

const words = (s: string) => s.split(/\s+/).filter(Boolean).length;

/** Parole a schermo di una slide (titolo escluso, nomi dei segnali esclusi). */
export const screenWords = (s: AulaSlide) => words([s.text ?? "", ...(s.points ?? [])].join(" "));

export type AulaCheck = { errors: string[]; warnings: string[] };

/**
 * Controlli deterministici: forma della lezione, affermazioni collegate,
 * codici del listato coperti da almeno una slide, lunghezze.
 */
export function checkAulaLesson(
  input: unknown,
  ctx: { chapterCodes: string[]; sceneExists?: (key: string) => boolean },
): AulaCheck & { lesson: AulaLesson | null } {
  const parsed = aulaLessonSchema.safeParse(input);
  if (!parsed.success) {
    return { lesson: null, errors: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`), warnings: [] };
  }
  const l = parsed.data;
  const errors: string[] = [];
  const warnings: string[] = [];

  if (l.slides[0].kind !== "cover") errors.push("la prima slide deve essere la copertina (cover)");
  if (l.slides[l.slides.length - 1].kind !== "quiz") errors.push("l'ultima slide deve essere «Quiz in classe» (quiz)");
  if (!l.slides.some((s) => s.kind === "recap")) errors.push("manca la slide «Le cose da ricordare» (recap)");

  const slideIds = new Set<string>();
  for (const s of l.slides) {
    if (slideIds.has(s.id)) errors.push(`slide ${s.id}: id doppio`);
    slideIds.add(s.id);
  }
  const claimIds = new Set<string>();
  for (const c of l.claims) {
    if (claimIds.has(c.id)) errors.push(`claim ${c.id}: id doppio`);
    claimIds.add(c.id);
  }
  const used = new Set<string>();
  for (const s of l.slides) {
    for (const c of s.claims ?? []) {
      if (!claimIds.has(c)) errors.push(`slide ${s.id}: affermazione ${c} inesistente`);
      used.add(c);
    }
    // Ogni slide che spiega deve poggiare su fonti.
    if ((s.kind === "concept" || s.kind === "family" || s.kind === "recap") && !s.claims?.length) {
      errors.push(`slide ${s.id}: nessuna affermazione con fonte (claims)`);
    }
    if (s.scene && ctx.sceneExists && !ctx.sceneExists(s.scene)) errors.push(`slide ${s.id}: scena ${s.scene} inesistente`);
    if (s.aside && ctx.sceneExists && !ctx.sceneExists(s.aside)) errors.push(`slide ${s.id}: scena accanto ${s.aside} inesistente`);
    if (s.aside && (s.scene || s.points || s.figures?.length)) errors.push(`slide ${s.id}: la scena accanto va solo sulle slide di solo testo`);
    if (s.kind === "family" && !s.codes?.length) errors.push(`slide ${s.id}: famiglia senza codici del listato`);
    if (screenWords(s) > AULA_LIMITS.screenWords) warnings.push(`slide ${s.id}: ${screenWords(s)} parole a schermo (riferimento ${AULA_LIMITS.screenWords})`);
    if (words(s.title) > AULA_LIMITS.titleWords) warnings.push(`slide ${s.id}: titolo di ${words(s.title)} parole (riferimento 2–${AULA_LIMITS.titleWords})`);
  }
  for (const c of l.claims) if (!used.has(c.id)) errors.push(`claim ${c.id}: non usata da nessuna slide`);
  if (l.slides.length > AULA_LIMITS.slides) warnings.push(`${l.slides.length} slide (oltre ${AULA_LIMITS.slides}: da rileggere una per una)`);

  // Famiglie di casi: ogni codice del listato dell'argomento ha la sua slide.
  const covered = new Set(l.slides.flatMap((s) => s.codes ?? []));
  const missing = ctx.chapterCodes.filter((c) => !covered.has(c));
  if (missing.length) errors.push(`codici del listato senza slide: ${missing.join(", ")}`);
  const extra = [...covered].filter((c) => !ctx.chapterCodes.includes(c));
  if (extra.length) errors.push(`codici che non sono dell'argomento: ${extra.join(", ")}`);

  return { lesson: l, errors, warnings };
}

/**
 * Coppie da far giudicare al verificatore: (1) ogni affermazione con la sua
 * citazione; (2) ogni slide che spiega, col testo a schermo contro le
 * affermazioni che la sostengono (la slide non deve dire più delle fonti).
 */
export const SLIDE_INDEX_BASE = 1000;
export function aulaSupportItems(l: AulaLesson): { index: number; text: string; quote: string; label: string }[] {
  const byId = new Map(l.claims.map((c) => [c.id, c]));
  return [
    ...l.claims.map((c, i) => ({ index: i, text: c.text, quote: c.quote, label: `affermazione ${c.id}` })),
    ...l.slides.flatMap((s, i) => {
      const screen = [s.title, s.text, ...(s.points ?? [])].filter(Boolean).join(". ");
      const backing = (s.claims ?? []).map((id) => byId.get(id)).filter(Boolean) as AulaClaim[];
      if (!backing.length || s.kind === "cover" || s.kind === "quiz") return [];
      return [{
        index: SLIDE_INDEX_BASE + i,
        text: screen,
        quote: backing.map((c) => `${c.text} [${c.ref}: «${c.quote}»]`).join(" "),
        label: `slide ${s.id}`,
      }];
    }),
  ];
}

/** «Fonti» in fondo alla lezione: riferimenti unici, nell'ordine in cui compaiono. */
export function aulaSourceList(l: AulaLesson): { source: string; ref: string }[] {
  const seen = new Set<string>();
  return l.claims.flatMap((c) => {
    const k = `${c.source}|${c.ref}`;
    if (seen.has(k)) return [];
    seen.add(k);
    return [{ source: c.source, ref: c.ref }];
  });
}

/** Slide della lezione in aula che spiegano i codici di un tema («Presenta il tema», fase 4). */
export function slidesForTopic(lesson: AulaLesson, codes: string[]): AulaSlide[] {
  const set = new Set(codes);
  return lesson.slides.filter(
    (sl) => (sl.kind === "family" || sl.kind === "concept") && (sl.codes ?? []).some((c) => set.has(c)),
  );
}
