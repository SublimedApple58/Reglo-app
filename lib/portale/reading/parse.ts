/**
 * Lettore di pratiche, foglio rosa, esercitazioni ed esami dal Portale
 * (REG-882, piano 014, punto 2). File puro: nessun browser, nessun DB.
 *
 * Il robot estrae dalle pagine le tabelle così come sono (`PortaleTable`:
 * intestazioni + celle di testo, con `TABLE_EXTRACTOR` dentro la pagina) e qui
 * diventano righe tipizzate. Le colonne si riconoscono dall'intestazione, con
 * più nomi possibili per colonna: i nomi veri del form web si tarano in W0 col
 * PIN (🟡); i campi e i formati vengono dai WSDL Richiesta Patenti v1.7
 * (`DettaglioRichiestaType`, `DettaglioFoglioRosaType`, `DatiFoglioRosaType`,
 * `EsercitazioniType`, `StatoRichiestaType`).
 *
 * Regola sui dati sanitari: una colonna che parla di medico, visita,
 * prescrizioni, lenti, patologie o diagnosi non viene mai letta.
 */

export type PortaleTable = { headers: string[]; rows: string[][] };

/** Stati della richiesta d'esame (WSDL `StatoRichiestaType`). */
export const MINISTRY_STATUSES = [
  "ATTIVO",
  "BLOCCATO_REVERSIBILE",
  "BLOCCATO_NON_REVERSIBILE",
  "BLOCCATO_PRESENZA_OSTATIVO",
  "BLOCCATO_ASSENZA_MINORAZIONI",
  "PAGATA_NON_PRENOTABILE",
  "DA_PAGARE",
  "ANNULLATO_UP_CON_CREDITO",
  "ANNULLATO_AG-AU_CON_CREDITO",
  "PAGAMENTO_DA_RIPETERE",
] as const;
export type MinistryStatus = (typeof MINISTRY_STATUSES)[number];

const SANITARY = /medic|visita|prescri|lent[ei]|patolog|diagnos|sanitar|cml|minoraz/i;

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const clean = (s: string | undefined) => {
  const t = (s ?? "").replace(/\s+/g, " ").trim();
  return t && t !== "-" && t !== "—" ? t : null;
};

/** «17/05/2026», «17-05-2026», «2026-05-17» → `2026-05-17`. */
export function portaleDate(raw: string | null): string | null {
  if (!raw) return null;
  const it = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/.exec(raw.trim());
  if (it) return `${it[3]}-${it[2].padStart(2, "0")}-${it[1].padStart(2, "0")}`;
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw.trim());
  return iso ? `${iso[1]}-${iso[2]}-${iso[3]}` : null;
}

/** «Pagamento da ripetere», «PAGAMENTO DA RIPETERE», «Annullato AG-AU con credito» → codice del WSDL. */
export function ministryStatus(raw: string | null): MinistryStatus | null {
  if (!raw) return null;
  const key = raw.trim().toUpperCase().replace(/\s+/g, "_");
  return (MINISTRY_STATUSES as readonly string[]).includes(key) ? (key as MinistryStatus) : null;
}

/** Marca operativa della richiesta d'esame (WSDL: 10 caratteri). */
const MARCA = /^([98EA]{2}[A-Z]{2}[A-Z_0-9]\d{5}|\d{2}[A-Z]{2}[A-Z_0-9]\d{5})$/;
/** Protocollo della richiesta (WSDL: `EA` + 2 lettere + 6 cifre). */
const PROTOCOLLO = /^EA[A-Z]{2}\d{6}$/;

type ColumnSpec<K extends string> = Record<K, RegExp>;

function columns<K extends string>(headers: string[], spec: ColumnSpec<K>): Partial<Record<K, number>> {
  const out: Partial<Record<K, number>> = {};
  headers.forEach((h, i) => {
    const n = norm(h);
    if (!n || SANITARY.test(n)) return;
    for (const k of Object.keys(spec) as K[]) {
      if (out[k] === undefined && spec[k].test(n)) {
        out[k] = i;
        break;
      }
    }
  });
  return out;
}

const cell = (row: string[], i: number | undefined) => (i === undefined ? null : clean(row[i]));

/* ── Richieste d'esame (ricerca) ── */

export type ExamRequestRow = {
  marcaOperativa: string | null;
  protocollo: string | null;
  status: MinistryStatus | null;
  statusRaw: string | null;
  paymentCode: string | null;
  insertedAt: string | null;
  lastName: string | null;
  firstName: string | null;
  taxCode: string | null;
  hasPhoto: boolean | null;
  hasSignature: boolean | null;
};

const REQUEST_COLUMNS = {
  marca: /^(marca( operativa)?|marca operativa protocollo|marca protocollo|n pratica)$/,
  protocollo: /^(protocollo( richiesta)?)$/,
  status: /^(stato( richiesta)?)$/,
  payment: /^(codice pagamento|cod pagamento|pagamento)$/,
  inserted: /^(data( di)? inserimento|inserita il|data richiesta)$/,
  lastName: /^cognome$/,
  firstName: /^nome$/,
  taxCode: /^(codice fiscale|cod fiscale|cf)$/,
  photo: /^(foto|presenza foto)$/,
  signature: /^(firma|presenza firma)$/,
};

const yesNo = (v: string | null) => (v === null ? null : /^(s|si|sì|x|presente)$/i.test(v.trim()));

export function parseExamRequests(table: PortaleTable): ExamRequestRow[] {
  const c = columns(table.headers, REQUEST_COLUMNS);
  if (c.marca === undefined && c.protocollo === undefined) return [];
  return table.rows
    .map((row) => {
      // La colonna «marca operativa / protocollo» del WSDL può avere l'una o l'altro.
      const first = cell(row, c.marca)?.toUpperCase().replace(/\s+/g, "") ?? null;
      const proto = cell(row, c.protocollo)?.toUpperCase().replace(/\s+/g, "") ?? null;
      const statusRaw = cell(row, c.status);
      return {
        marcaOperativa: first && MARCA.test(first) ? first : null,
        protocollo: proto && PROTOCOLLO.test(proto) ? proto : first && PROTOCOLLO.test(first) ? first : null,
        status: ministryStatus(statusRaw),
        statusRaw,
        paymentCode: cell(row, c.payment),
        insertedAt: portaleDate(cell(row, c.inserted)),
        lastName: cell(row, c.lastName)?.toUpperCase() ?? null,
        firstName: cell(row, c.firstName)?.toUpperCase() ?? null,
        taxCode: cell(row, c.taxCode)?.toUpperCase() ?? null,
        hasPhoto: yesNo(cell(row, c.photo)),
        hasSignature: yesNo(cell(row, c.signature)),
      };
    })
    .filter((r) => r.marcaOperativa || r.protocollo);
}

/* ── Foglio rosa ── */

export type PinkSheetRow = {
  marcaOperativa: string | null;
  statino: string | null;
  issuedAt: string | null;
  expiresAt: string | null;
  lastName: string | null;
  firstName: string | null;
};

const PINK_COLUMNS = {
  marca: /^(marca( operativa)?( foglio rosa)?)$/,
  statino: /^(statino|codice statino|n statino)$/,
  issued: /^(data( di)? emissione|emesso il|emissione)$/,
  expires: /^(data( di)? scadenza|scade il|scadenza)$/,
  lastName: /^cognome$/,
  firstName: /^nome$/,
};

export function parsePinkSheets(table: PortaleTable): PinkSheetRow[] {
  const c = columns(table.headers, PINK_COLUMNS);
  if (c.statino === undefined) return [];
  return table.rows
    .map((row) => {
      const marca = cell(row, c.marca)?.toUpperCase().replace(/\s+/g, "") ?? null;
      const statino = cell(row, c.statino)?.toUpperCase() ?? null;
      return {
        marcaOperativa: marca && MARCA.test(marca) ? marca : null,
        // WSDL: `statino` CharSei.
        statino: statino && /^[A-Z0-9]{6}$/.test(statino) ? statino : null,
        issuedAt: portaleDate(cell(row, c.issued)),
        expiresAt: portaleDate(cell(row, c.expires)),
        lastName: cell(row, c.lastName)?.toUpperCase() ?? null,
        firstName: cell(row, c.firstName)?.toUpperCase() ?? null,
      };
    })
    .filter((r) => r.statino);
}

/* ── Esercitazioni di guida ── */

export type DrivingLessonRow = {
  module: "A" | "B" | "C" | "D" | null;
  hour: number | null;
  plate: string | null;
  date: string | null;
  startTime: string | null;
  minutes: number | null;
  instructorFirstName: string | null;
  instructorLastName: string | null;
};

const LESSON_COLUMNS = {
  module: /^(tipo( esercitazione)?|modulo)$/,
  hour: /^(ora|progressivo( ora)?|ora progressiva)$/,
  plate: /^(targa( veicolo)?)$/,
  date: /^(data( esercitazione)?)$/,
  start: /^(ora inizio|inizio|ora di inizio)$/,
  minutes: /^(durata( esercitazione)?( minuti)?)$/,
  instructorFirstName: /^(nome istruttore)$/,
  instructorLastName: /^(cognome istruttore)$/,
  instructor: /^istruttore$/,
};

export function parseDrivingLessons(table: PortaleTable): DrivingLessonRow[] {
  const c = columns(table.headers, LESSON_COLUMNS);
  if (c.plate === undefined || c.date === undefined) return [];
  return table.rows
    .map((row) => {
      const mod = cell(row, c.module)?.toUpperCase() ?? null;
      const minutes = Number(cell(row, c.minutes)?.replace(/\D/g, "") || NaN);
      const hour = Number(cell(row, c.hour)?.replace(/\D/g, "") || NaN);
      const start = cell(row, c.start);
      // «Mario Rossi» in una colonna sola: il cognome è l'ultima parola (meglio dei due campi separati).
      const whole = cell(row, c.instructor);
      const split = whole ? whole.split(" ") : [];
      return {
        module: mod && /^[ABCD]$/.test(mod) ? (mod as DrivingLessonRow["module"]) : null,
        hour: Number.isInteger(hour) && hour >= 1 && hour <= 4 ? hour : null,
        plate: cell(row, c.plate)?.toUpperCase().replace(/\s+/g, "") ?? null,
        date: portaleDate(cell(row, c.date)),
        startTime: start && /^\d{1,2}[:.]\d{2}$/.test(start) ? start.replace(".", ":").padStart(5, "0") : null,
        minutes: [30, 60, 90, 120].includes(minutes) ? minutes : null,
        instructorFirstName: cell(row, c.instructorFirstName) ?? (split.length > 1 ? split.slice(0, -1).join(" ") : null),
        instructorLastName: cell(row, c.instructorLastName) ?? (split.length ? split[split.length - 1] : null),
      };
    })
    .filter((r) => r.date && r.plate);
}

/* ── Prenotazioni d'esame (SUPE) ── */

export type ExamBookingRow = {
  kind: "theory" | "driving" | null;
  date: string | null;
  time: string | null;
  place: string | null;
  lastName: string | null;
  firstName: string | null;
  taxCode: string | null;
  outcome: "passed" | "failed" | "absent" | null;
  outcomeRaw: string | null;
};

const BOOKING_COLUMNS = {
  kind: /^(tipo( (prova|esame))?|prova|esame)$/,
  date: /^(data( (esame|prova|seduta))?)$/,
  time: /^(ora( (esame|prova|seduta))?|orario)$/,
  place: /^(sede|luogo|sede d esame|ufficio)$/,
  lastName: /^cognome$/,
  firstName: /^nome$/,
  taxCode: /^(codice fiscale|cf)$/,
  outcome: /^(esito)$/,
};

export function parseExamBookings(table: PortaleTable): ExamBookingRow[] {
  const c = columns(table.headers, BOOKING_COLUMNS);
  if (c.date === undefined || (c.lastName === undefined && c.taxCode === undefined)) return [];
  return table.rows
    .map((row) => {
      const kind = norm(cell(row, c.kind) ?? "");
      const outcomeRaw = cell(row, c.outcome);
      const o = norm(outcomeRaw ?? "");
      const time = cell(row, c.time);
      return {
        kind: /teori|quiz/.test(kind) ? ("theory" as const) : /guid|pratic/.test(kind) ? ("driving" as const) : null,
        date: portaleDate(cell(row, c.date)),
        time: time && /^\d{1,2}[:.]\d{2}$/.test(time) ? time.replace(".", ":").padStart(5, "0") : null,
        place: cell(row, c.place),
        lastName: cell(row, c.lastName)?.toUpperCase() ?? null,
        firstName: cell(row, c.firstName)?.toUpperCase() ?? null,
        taxCode: cell(row, c.taxCode)?.toUpperCase() ?? null,
        outcome: /^(idone|promoss|superat)/.test(o)
          ? ("passed" as const)
          : /^(non idone|respint|bocciat|non superat)/.test(o)
            ? ("failed" as const)
            : /^assent/.test(o)
              ? ("absent" as const)
              : null,
        outcomeRaw,
      };
    })
    .filter((r) => r.date);
}

/* ── Sedute d'esame (SUPE, «disponibilitaSessioneEsameEP») ── */

/**
 * Una seduta d'esame dell'ufficio provinciale come la mostra SUPE (W0 23/12:
 * 19 colonne, intestazioni vere). Non ci sono persone: sono le sedute aperte
 * dalla Motorizzazione con i posti per l'autoscuola. Le colonne senza
 * intestazione (selezione, icone, codice a due lettere) non si leggono.
 */
export type ExamSessionRow = {
  date: string | null;
  bookingDeadline: string | null;
  examRaw: string | null;
  kind: "theory" | "driving" | null;
  /** «F.O»: significato da confermare (🟡), resta grezzo. */
  foRaw: string | null;
  office: string | null;
  locationCode: string | null;
  room: string | null;
  shifts: number | null;
  examiners: number | null;
  seats: number | null;
  booked: number | null;
  /** Posti riservati all'autoscuola e già presi da lei («Aut.»). */
  schoolSeats: number | null;
  schoolBooked: number | null;
  schoolFree: number | null;
  place: string | null;
  statusRaw: string | null;
};

const SESSION_COLUMNS = {
  date: /^data ses(sione)?$/,
  deadline: /^limite pren(otazione)?$/,
  exam: /^esame$/,
  fo: /^f o$/,
  office: /^ufficio prov(inciale)?$/,
  location: /^loc(alita)?$/,
  room: /^aula$/,
  shifts: /^turni$/,
  examiners: /^esam(inatori)?$/,
  seatsSchool: /^cand poss aut$/,
  bookedSchool: /^cand pren aut$/,
  seats: /^cand poss$/,
  booked: /^cand pren$/,
  place: /^desc(rizione)? localita$/,
  status: /^stato$/,
};

const int = (v: string | null) => (v !== null && /^\d+$/.test(v) ? Number(v) : null);

export function parseExamSessions(table: PortaleTable): ExamSessionRow[] {
  const c = columns(table.headers, SESSION_COLUMNS);
  if (c.date === undefined || c.seats === undefined || c.booked === undefined) return [];
  return table.rows
    .map((row) => {
      const examRaw = cell(row, c.exam);
      const e = norm(examRaw ?? "");
      const schoolSeats = int(cell(row, c.seatsSchool));
      const schoolBooked = int(cell(row, c.bookedSchool));
      return {
        date: portaleDate(cell(row, c.date)),
        bookingDeadline: portaleDate(cell(row, c.deadline)),
        examRaw,
        kind: /guid|pratic/.test(e) ? ("driving" as const) : /quiz|teori|scritt|oral/.test(e) ? ("theory" as const) : null,
        foRaw: cell(row, c.fo),
        office: cell(row, c.office)?.toUpperCase() ?? null,
        locationCode: cell(row, c.location),
        room: cell(row, c.room),
        shifts: int(cell(row, c.shifts)),
        examiners: int(cell(row, c.examiners)),
        seats: int(cell(row, c.seats)),
        booked: int(cell(row, c.booked)),
        schoolSeats,
        schoolBooked,
        schoolFree: schoolSeats !== null && schoolBooked !== null ? Math.max(0, schoolSeats - schoolBooked) : null,
        place: cell(row, c.place),
        statusRaw: cell(row, c.status),
      };
    })
    .filter((r) => r.date);
}

/* ── Situazione candidati (SUPE, «Read_initActionSituazioneCandidati») ── */

/**
 * Una riga dell'esito della ricerca «Situazione Candidati»: un candidato
 * dell'autoscuola su una seduta. Il form di ricerca è noto dal W0 del 23/12
 * (Tipo Sessione, Conseguimento Esame, Ufficio Prov., Stato Candidati, Data
 * Sess. da/a, Tipo Esame, Stato Richiesta); le colonne dell'esito NON sono
 * ancora state viste (🟡): qui più nomi possibili per colonna, si tarano al
 * primo giro col PIN guardando solo le intestazioni.
 */
export type CandidateSituationRow = {
  kind: "theory" | "driving" | null;
  examRaw: string | null;
  date: string | null;
  time: string | null;
  office: string | null;
  lastName: string | null;
  firstName: string | null;
  taxCode: string | null;
  /** Stato del candidato sulla seduta: elenco del Portale, resta anche grezzo. */
  status: "booked" | "cancelled" | "passed" | "failed" | "absent" | null;
  statusRaw: string | null;
  requestStatusRaw: string | null;
};

const CANDIDATE_COLUMNS = {
  date: /^data (ses(s|sione)?|seduta|esame)$/,
  time: /^(ora|orario|turno|ora (esame|seduta))$/,
  exam: /^(tipo esame|esame|prova|tipo prova)$/,
  office: /^(ufficio prov(inciale)?|ufficio|up)$/,
  lastName: /^cognome$/,
  firstName: /^nome$/,
  taxCode: /^(codice fiscale|cod fiscale|cf)$/,
  // «Esito» da solo non basta: è anche nelle prenotazioni d'esame.
  status: /^(stato candidat[oi]|stato)$/,
  requestStatus: /^stato richiesta$/,
};

export function candidateStatus(raw: string | null): CandidateSituationRow["status"] {
  const o = norm(raw ?? "");
  if (!o) return null;
  if (/^(non idone|respint|bocciat|non superat)/.test(o)) return "failed";
  if (/^(idone|promoss|superat)/.test(o)) return "passed";
  if (/^assent/.test(o)) return "absent";
  if (/^(annullat|cancellat|rinunci|stornat)/.test(o)) return "cancelled";
  if (/^(prenotat|ammess|confermat|assegnat)/.test(o)) return "booked";
  return null;
}

export function parseCandidateSituation(table: PortaleTable): CandidateSituationRow[] {
  const c = columns(table.headers, CANDIDATE_COLUMNS);
  // Serve la data della seduta, una persona e uno stato: senza stato è un'altra tabella.
  if (c.date === undefined || (c.lastName === undefined && c.taxCode === undefined) || (c.status === undefined && c.requestStatus === undefined)) return [];
  return table.rows
    .map((row) => {
      const examRaw = cell(row, c.exam);
      const e = norm(examRaw ?? "");
      const time = cell(row, c.time);
      const statusRaw = cell(row, c.status);
      return {
        kind: /guid|pratic/.test(e) ? ("driving" as const) : /quiz|teori|scritt|oral/.test(e) ? ("theory" as const) : null,
        examRaw,
        date: portaleDate(cell(row, c.date)),
        time: time && /^\d{1,2}[:.]\d{2}$/.test(time) ? time.replace(".", ":").padStart(5, "0") : null,
        office: cell(row, c.office)?.toUpperCase() ?? null,
        lastName: cell(row, c.lastName)?.toUpperCase() ?? null,
        firstName: cell(row, c.firstName)?.toUpperCase() ?? null,
        taxCode: cell(row, c.taxCode)?.toUpperCase() ?? null,
        status: candidateStatus(statusRaw),
        statusRaw,
        requestStatusRaw: cell(row, c.requestStatus),
      };
    })
    .filter((r) => r.date);
}

/**
 * Da eseguire DENTRO la pagina del Portale (`page.evaluate(TABLE_EXTRACTOR)`):
 * tutte le tabelle con almeno un'intestazione, come testo. Niente input né
 * campi nascosti: solo ciò che si vede.
 */
export const TABLE_EXTRACTOR = `(() => Array.from(document.querySelectorAll("table")).map((t) => {
  const text = (el) => (el.innerText || el.textContent || "").replace(/\\s+/g, " ").trim();
  const headRow = t.querySelector("thead tr") || Array.from(t.querySelectorAll("tr")).find((r) => r.querySelector("th"));
  const headers = headRow ? Array.from(headRow.children).map(text) : [];
  const rows = Array.from(t.querySelectorAll("tbody tr, tr")).filter((r) => r !== headRow && r.querySelector("td")).map((r) => Array.from(r.children).map(text));
  return { headers, rows };
}).filter((t) => t.headers.length > 0))()`;
