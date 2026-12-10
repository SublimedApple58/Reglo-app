/**
 * Elenco ufficiale di comuni, province e stati esteri, con ricerca (REG-879).
 *
 * Dati in `lib/geo/data/italian-places.json`, generati da
 * `scripts/geo/build-italian-places.mjs` (fonti ANPR e ISTAT, vedi
 * docs/features/elenco-comuni.md). Mai testo libero per un luogo: il
 * fascicolo salva il codice catastale (comuni) o il codice Z (stati esteri).
 *
 * - Residenza: solo i comuni di oggi.
 * - Nascita: anche i comuni soppressi o fusi, validi alla data di nascita,
 *   con il comune di oggi in cui sono confluiti («oggi …»). Il codice
 *   fiscale usa il codice catastale del comune di allora.
 */
import rawData from "./data/italian-places.json";

type ComuneRow = [
  catastale: string,
  istat: string,
  nome: string,
  altraDenominazione: string | null,
  siglaProvincia: string | null,
  validoDal: string | null,
  validoAl: string | null,
  catastaleOggi: string | null,
];
type StatoRow = [
  codice: string,
  nome: string,
  iso3: string | null,
  validoDal: string | null,
  validoAl: string | null,
  nascita: boolean,
  residenza: boolean,
  tipo: string | null,
];
type PlacesData = {
  province: Provincia[];
  comuni: ComuneRow[];
  stati: StatoRow[];
};

export type Provincia = { sigla: string; nome: string; regione: string };

export type Comune = {
  /** Codice catastale (Belfiore), es. «H501»: è quello del codice fiscale */
  catastale: string;
  /** Codice ISTAT del comune nel periodo di validità */
  istat: string;
  nome: string;
  /** Nome nell'altra lingua ufficiale (es. «Bozen») */
  altraDenominazione: string | null;
  provincia: { sigla: string | null; nome: string | null };
  validoDal: string | null;
  /** null = comune esistente oggi */
  validoAl: string | null;
  attivo: boolean;
  /** Per un comune soppresso o rinominato: il comune di oggi in cui è confluito */
  oggi: { catastale: string; nome: string; siglaProvincia: string | null } | null;
};

export type StatoEstero = {
  /** Codice dell'Agenzia delle Entrate, es. «Z404»: è quello del codice fiscale */
  codice: string;
  nome: string;
  iso3: string | null;
  validoDal: string | null;
  validoAl: string | null;
  ammessoPerNascita: boolean;
  ammessoPerResidenza: boolean;
  tipo: string | null;
};

export type UsoLuogo = "nascita" | "residenza";

const data = rawData as unknown as PlacesData;

const provinceBySigla = new Map(data.province.map((p) => [p.sigla, p]));
const activeByCatastale = new Map<string, ComuneRow>();
for (const row of data.comuni) if (row[6] === null) activeByCatastale.set(row[0], row);

/** Minuscole, senza accenti né punteggiatura: «Sant'Agata de' Goti» → «sant agata de goti». */
export const normalizePlaceText = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const comuneFromRow = (row: ComuneRow): Comune => {
  const [catastale, istat, nome, altra, sigla, validoDal, validoAl, catastaleOggi] = row;
  let oggi: Comune["oggi"] = null;
  if (validoAl !== null && catastaleOggi) {
    const today = activeByCatastale.get(catastaleOggi);
    // «Oggi» solo se qualcosa è cambiato: altro comune, altro nome o altra provincia.
    const changed =
      today &&
      (today[0] !== catastale ||
        normalizePlaceText(today[2]) !== normalizePlaceText(nome) ||
        today[4] !== sigla);
    if (today && changed) {
      oggi = { catastale: today[0], nome: today[2], siglaProvincia: today[4] };
    }
  }
  return {
    catastale,
    istat,
    nome,
    altraDenominazione: altra,
    provincia: { sigla, nome: sigla ? provinceBySigla.get(sigla)?.nome ?? null : null },
    validoDal,
    validoAl,
    attivo: validoAl === null,
    oggi,
  };
};

const statoFromRow = (row: StatoRow): StatoEstero => ({
  codice: row[0],
  nome: row[1],
  iso3: row[2],
  validoDal: row[3],
  validoAl: row[4],
  ammessoPerNascita: row[5],
  ammessoPerResidenza: row[6],
  tipo: row[7],
});

const validAt = (validoDal: string | null, validoAl: string | null, date: string) =>
  (validoDal === null || validoDal <= date) && (validoAl === null || date <= validoAl);

/** Indici di ricerca, costruiti una volta per processo. */
type Indexed<T> = { row: T; name: string; words: string[]; extra: string[] };
const comuniIndex: Indexed<ComuneRow>[] = data.comuni.map((row) => {
  const name = normalizePlaceText(row[2]);
  const other = row[3] ? normalizePlaceText(row[3]) : "";
  return {
    row,
    name,
    words: `${name} ${other}`.split(" ").filter(Boolean),
    extra: [other, row[4]?.toLowerCase() ?? ""].filter(Boolean),
  };
});
const statiIndex: Indexed<StatoRow>[] = data.stati.map((row) => {
  const name = normalizePlaceText(row[1]);
  return { row, name, words: name.split(" ").filter(Boolean), extra: [row[2]?.toLowerCase() ?? ""].filter(Boolean) };
});

/**
 * 0 = nome identico, 1 = il nome comincia con la ricerca, 2 = ogni parola
 * della ricerca è l'inizio di una parola del nome (o la sigla della
 * provincia), 3 = la ricerca è dentro il nome. null = nessuna corrispondenza.
 */
const score = (item: Indexed<unknown>, query: string, tokens: string[]): number | null => {
  if (item.name === query || item.extra.includes(query)) return 0;
  if (item.name.startsWith(query)) return 1;
  if (tokens.every((t) => item.words.some((w) => w.startsWith(t)) || item.extra.includes(t))) return 2;
  if (query.length >= 3 && item.name.includes(query)) return 3;
  return null;
};

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export type SearchComuniOptions = {
  uso: UsoLuogo;
  /** Solo per `nascita`: data di nascita AAAA-MM-GG; restringe ai comuni validi quel giorno */
  data?: string | null;
  limit?: number;
};

/**
 * Cerca un comune per nome (anche parziale, senza accenti, con la sigla
 * della provincia: «san donato mi»). Prima i nomi che cominciano con la
 * ricerca, poi i comuni di oggi, poi i nomi più corti.
 */
export const searchComuni = (query: string, options: SearchComuniOptions): Comune[] => {
  const q = normalizePlaceText(query);
  if (q.length < 2) return [];
  const tokens = q.split(" ");
  const limit = Math.min(Math.max(options.limit ?? 20, 1), 50);
  const date = options.uso === "nascita" && options.data && ISO_DATE.test(options.data) ? options.data : null;

  const hits: { item: Indexed<ComuneRow>; s: number }[] = [];
  for (const item of comuniIndex) {
    const [, , , , , validoDal, validoAl] = item.row;
    if (options.uso === "residenza" && validoAl !== null) continue;
    if (date && !validAt(validoDal, validoAl, date)) continue;
    const s = score(item, q, tokens);
    if (s !== null) hits.push({ item, s });
  }

  // Senza data di nascita lo stesso comune compare in più periodi (cambi di
  // provincia): se ne tiene uno per catastale + nome, il più recente. Con la
  // data resta solo il periodo giusto, con la provincia di allora.
  const seen = new Map<string, { item: Indexed<ComuneRow>; s: number }>();
  for (const hit of hits) {
    const key = `${hit.item.row[0]}|${hit.item.name}`;
    const prev = seen.get(key);
    if (!prev || (hit.item.row[5] ?? "") > (prev.item.row[5] ?? "")) seen.set(key, hit);
  }

  return [...seen.values()]
    .sort(
      (a, b) =>
        a.s - b.s ||
        Number(a.item.row[6] !== null) - Number(b.item.row[6] !== null) ||
        a.item.name.length - b.item.name.length ||
        a.item.name.localeCompare(b.item.name, "it")
    )
    .slice(0, limit)
    .map((hit) => comuneFromRow(hit.item.row));
};

/**
 * Comune dal codice catastale. Con `data` quello valido quel giorno (per il
 * luogo di nascita), altrimenti quello di oggi o, se soppresso, l'ultimo.
 */
export const getComune = (catastale: string, options: { data?: string | null } = {}): Comune | null => {
  const code = catastale.trim().toUpperCase();
  const rows = data.comuni.filter((row) => row[0] === code);
  if (!rows.length) return null;
  const date = options.data && ISO_DATE.test(options.data) ? options.data : null;
  const chosen = date
    ? rows.find((row) => validAt(row[5], row[6], date))
    : rows.find((row) => row[6] === null) ?? [...rows].sort((a, b) => (b[6] ?? "").localeCompare(a[6] ?? ""))[0];
  return chosen ? comuneFromRow(chosen) : null;
};

export const listProvince = (): Provincia[] => data.province;

export const getProvincia = (sigla: string): Provincia | null =>
  provinceBySigla.get(sigla.trim().toUpperCase()) ?? null;

export type SearchStatiOptions = { uso: UsoLuogo; data?: string | null; limit?: number };

/** Cerca uno stato estero (nome italiano o codice ISO a tre lettere). */
export const searchStatiEsteri = (query: string, options: SearchStatiOptions): StatoEstero[] => {
  const q = normalizePlaceText(query);
  if (q.length < 2) return [];
  const tokens = q.split(" ");
  const limit = Math.min(Math.max(options.limit ?? 20, 1), 50);
  const date = options.data && ISO_DATE.test(options.data) ? options.data : null;
  return statiIndex
    .filter(({ row }) => (options.uso === "nascita" ? row[5] : row[6]))
    .filter(({ row }) => (date ? validAt(row[3], row[4], date) : true))
    .map((item) => ({ item, s: score(item, q, tokens) }))
    .filter((hit): hit is { item: Indexed<StatoRow>; s: number } => hit.s !== null)
    .sort((a, b) => a.s - b.s || a.item.name.localeCompare(b.item.name, "it"))
    .slice(0, limit)
    .map((hit) => statoFromRow(hit.item.row));
};

/** Il nome dello stato di una cittadinanza (codice ISO a tre lettere): «ITA» → «Italia». */
export const citizenshipName = (iso3: string | null | undefined): string | null => {
  const code = iso3?.trim().toUpperCase();
  if (!code) return null;
  if (code === "ITA") return "Italia";
  const rows = data.stati.filter((r) => r[2] === code);
  // Lo stato di oggi prima di quelli che non esistono più.
  const row = rows.find((r) => r[4] === null) ?? rows[0];
  return row ? row[1] : null;
};

export const getStatoEstero = (codice: string): StatoEstero | null => {
  const code = codice.trim().toUpperCase();
  const row = data.stati.find((r) => r[0] === code);
  return row ? statoFromRow(row) : null;
};
