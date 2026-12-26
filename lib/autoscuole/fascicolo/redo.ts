/**
 * REG-865 — «Chiedi di rifare»: la segreteria rimanda indietro una voce del
 * fascicolo spiegando cosa non va. File puro: voci, motivi rapidi, frase per
 * l'allievo e lo stato di una richiesta. Il contratto per l'app è in
 * `docs/features/fascicolo-web.md` (sezione «Chiedi di rifare»).
 *
 * Una richiesta non si chiude con una chiamata. Quando nasce si salva
 * l'impronta del contenuto della voce (`snapshot`); finché il contenuto è
 * quello, la voce è «da rifare» e nel semaforo conta come mancante. Quando
 * l'allievo la rifà con le API di sempre il contenuto cambia: la richiesta si
 * chiude da sola e la voce torna «da verificare» finché la segreteria non
 * conferma. Così nessun percorso di caricamento (di oggi o futuro) deve
 * ricordarsi di azzerare qualcosa.
 */

/** Le voci che si possono rimandare. I documenti in più sono `other:<chiave>`. */
export const REDO_TARGETS = [
  "photo",
  "signature",
  "identity",
  "residence_permit",
  "health_card",
  "medical_certificate",
] as const;
export type RedoTarget = (typeof REDO_TARGETS)[number] | `other:${string}`;

export const isRedoTarget = (value: string): value is RedoTarget =>
  (REDO_TARGETS as readonly string[]).includes(value) || /^other:[a-z0-9_]{2,40}$/.test(value);

export type RedoReason = { code: string; label: string };

const DOCUMENT_REASONS: RedoReason[] = [
  // Senza genere: valgono per «la tessera», «il passaporto», «la carta d'identità».
  { code: "unreadable", label: "Non si legge" },
  { code: "expired", label: "La scadenza è passata" },
  { code: "back_missing", label: "Manca il retro" },
  { code: "cut_off", label: "L'immagine è tagliata" },
  { code: "wrong_document", label: "È un altro documento" },
];

const REASONS: Record<(typeof REDO_TARGETS)[number], RedoReason[]> = {
  photo: [
    { code: "face_not_visible", label: "Il viso non si vede bene" },
    { code: "background_not_plain", label: "Lo sfondo non è chiaro" },
    { code: "dark_glasses", label: "Occhiali scuri o cappello" },
    { code: "blurry", label: "La foto è sfocata o scura" },
  ],
  signature: [
    { code: "not_readable", label: "La firma non si legge" },
    { code: "outside_box", label: "La firma esce dal riquadro" },
  ],
  identity: DOCUMENT_REASONS,
  residence_permit: DOCUMENT_REASONS,
  health_card: DOCUMENT_REASONS,
  medical_certificate: [
    { code: "receipt_unreadable", label: "La ricevuta non si legge" },
    { code: "protocol_mismatch", label: "Il protocollo non corrisponde" },
    { code: "expired", label: "È scaduto" },
    { code: "anamnestic_missing", label: "Manca il certificato anamnestico" },
  ],
};

/** I motivi rapidi adatti a una voce. */
export const redoReasonsFor = (target: RedoTarget): RedoReason[] =>
  target.startsWith("other:") ? DOCUMENT_REASONS : REASONS[target as (typeof REDO_TARGETS)[number]];

export const REDO_NOTE_MAX = 300;
export const REDO_REASONS_MAX = 5;

/** Come si chiama la voce nella frase per l'allievo. */
const TARGET_NAMES: Record<(typeof REDO_TARGETS)[number], string> = {
  photo: "Foto",
  signature: "Firma",
  identity: "Documento d'identità",
  residence_permit: "Permesso di soggiorno",
  health_card: "Tessera sanitaria",
  medical_certificate: "Certificato medico",
};

export const redoTargetName = (target: RedoTarget, otherLabel?: string | null) =>
  target.startsWith("other:") ? (otherLabel ?? "Documento") : TARGET_NAMES[target as (typeof REDO_TARGETS)[number]];

/** La voce dell'app e il campo da riaprire (link di REG-877). I documenti in più non hanno una voce nell'app. */
export const REDO_APP_TARGETS: Record<(typeof REDO_TARGETS)[number], { item: string; field: string }> = {
  photo: { item: "photo_signature", field: "photo" },
  signature: { item: "photo_signature", field: "signature" },
  identity: { item: "identity_document", field: "identityDocument" },
  residence_permit: { item: "identity_document", field: "residencePermit" },
  health_card: { item: "tax_code", field: "taxCode" },
  medical_certificate: { item: "medical_certificate", field: "medicalCertificate" },
};

export const redoAppTarget = (target: RedoTarget) =>
  target.startsWith("other:") ? null : REDO_APP_TARGETS[target as (typeof REDO_TARGETS)[number]];

const lowerFirst = (s: string) => (s ? s[0].toLowerCase() + s.slice(1) : s);

/** I motivi scelti, con l'etichetta. I codici che la voce non conosce si scartano. */
export const resolveRedoReasons = (target: RedoTarget, codes: readonly string[]): RedoReason[] => {
  const known = redoReasonsFor(target);
  return codes.map((code) => known.find((r) => r.code === code)).filter((r): r is RedoReason => Boolean(r));
};

/**
 * Piano gestionale/012 — la richiesta è di rifare ciò che c'è (`redo`) o di
 * caricare ciò che manca (`missing`). Non ha una colonna: «da caricare» è la
 * richiesta nata su una voce vuota, cioè con l'impronta vuota.
 */
export type RedoKind = "redo" | "missing";
export const MISSING_SNAPSHOT = "";
export const redoKindOf = (row: { snapshot: string }): RedoKind => (row.snapshot === MISSING_SNAPSHOT ? "missing" : "redo");

/**
 * «Foto da rifare: il viso non si vede bene, occhiali scuri o cappello. Senza occhiali da sole, grazie.»
 * Da caricare (piano 012): «Certificato medico da caricare. Entro venerdì, grazie.»
 */
export function redoMessage(
  target: RedoTarget,
  reasons: readonly RedoReason[],
  note: string | null | undefined,
  otherLabel?: string | null,
  kind: RedoKind = "redo",
): string {
  const name = redoTargetName(target, otherLabel);
  const why = reasons.map((r) => lowerFirst(r.label)).join(", ");
  const cleanNote = note?.trim();
  const verb = kind === "missing" ? "da caricare" : "da rifare";
  const head = why ? `${name} ${verb}: ${why}.` : `${name} ${verb}.`;
  return cleanNote ? `${head} ${/[.!?]$/.test(cleanNote) ? cleanNote : `${cleanNote}.`}` : head;
}

/* ----------------------------------------------------------------- stato */

export type RedoRow = {
  target: string;
  reasons: string[];
  note: string | null;
  snapshot: string;
  requestedAt: Date;
  requestedById: string | null;
  closedAt: Date | null;
};

/** Il contenuto di una voce com'è adesso. */
export type RedoContent = {
  /** Impronta del contenuto; `null` se la voce non c'è (niente da rifare). */
  snapshot: string | null;
  /** Quando la segreteria ha confermato QUESTO contenuto, se l'ha fatto. */
  confirmedBySchoolAt: Date | null;
  /** Qualcuno verifica questa voce? La firma no: rifatta, è a posto. */
  verifiable: boolean;
};

/**
 * - `open`: da rifare, il contenuto è ancora quello rimandato;
 * - `resubmitted`: l'allievo l'ha rifatta, la segreteria non ha ancora confermato;
 * - `closed`: ritirata, sostituita, oppure rifatta e confermata.
 */
export type RedoState = "open" | "resubmitted" | "closed";

export function redoState(row: RedoRow, content: RedoContent): RedoState {
  if (row.closedAt) return "closed";
  // Una voce vuota ha l'impronta vuota: così «da caricare» resta aperta finché non arriva.
  if ((content.snapshot ?? MISSING_SNAPSHOT) === row.snapshot) return "open";
  if (!content.verifiable) return "closed";
  return content.confirmedBySchoolAt && content.confirmedBySchoolAt > row.requestedAt ? "closed" : "resubmitted";
}

/** L'impronta di una voce: i pezzi che l'allievo cambia quando la rifà. */
export const redoSnapshot = (parts: Array<string | null | undefined>) => parts.map((p) => p ?? "").join("|");

/** La richiesta più recente per voce, con il suo stato (quelle chiuse si saltano). */
export type ActiveRedo = {
  target: RedoTarget;
  /** Assente = `redo` (le richieste di prima del piano 012). */
  kind?: RedoKind;
  state: Exclude<RedoState, "closed">;
  reasons: RedoReason[];
  note: string | null;
  message: string;
  requestedAt: Date;
  requestedById: string | null;
};

/**
 * Le richieste a cui l'allievo ha risposto e che si sono chiuse da sole col
 * contenuto: confermate dalla segreteria, oppure (firma, che non si conferma)
 * rifatte o caricate. Non sono più vive ma erano state chieste: per un già
 * iscritto la voce resta nel fascicolo, «Confermata» (Tiziano, 26/12/2026).
 * Le ritirate e le sostituite hanno `closedAt` e qui non ci sono.
 */
export type AnsweredRedo = { target: RedoTarget; requestedAt: Date; confirmed: boolean };

export function answeredRedos(
  rows: readonly RedoRow[],
  contentOf: (target: RedoTarget) => RedoContent | null,
): AnsweredRedo[] {
  const latest = new Map<string, RedoRow>();
  for (const row of rows) {
    const current = latest.get(row.target);
    if (!current || row.requestedAt > current.requestedAt) latest.set(row.target, row);
  }
  const out: AnsweredRedo[] = [];
  for (const row of latest.values()) {
    if (row.closedAt || !isRedoTarget(row.target)) continue;
    const content = contentOf(row.target);
    if (!content || redoState(row, content) !== "closed") continue;
    out.push({ target: row.target, requestedAt: row.requestedAt, confirmed: content.verifiable });
  }
  return out;
}

/** Richiesta ancora viva (aperta, o rifatta e da confermare): solo queste si ritirano. */
export function isLiveRedo(row: RedoRow, contentOf: (target: RedoTarget) => RedoContent | null): boolean {
  if (row.closedAt || !isRedoTarget(row.target)) return false;
  const content = contentOf(row.target);
  return !content || redoState(row, content) !== "closed";
}

export function activeRedos(
  rows: readonly RedoRow[],
  contentOf: (target: RedoTarget) => RedoContent | null,
  otherLabel: (target: RedoTarget) => string | null = () => null,
): ActiveRedo[] {
  const latest = new Map<string, RedoRow>();
  for (const row of rows) {
    const current = latest.get(row.target);
    if (!current || row.requestedAt > current.requestedAt) latest.set(row.target, row);
  }
  const out: ActiveRedo[] = [];
  for (const row of latest.values()) {
    if (!isRedoTarget(row.target)) continue;
    const content = contentOf(row.target);
    if (!content) continue;
    const state = redoState(row, content);
    if (state === "closed") continue;
    const reasons = resolveRedoReasons(row.target, row.reasons);
    const kind = redoKindOf(row);
    out.push({
      target: row.target,
      kind,
      state,
      reasons,
      note: row.note,
      message: redoMessage(row.target, reasons, row.note, otherLabel(row.target), kind),
      requestedAt: row.requestedAt,
      requestedById: row.requestedById,
    });
  }
  return out;
}
