#!/usr/bin/env node
/**
 * Costruisce lib/geo/data/italian-places.json: comuni (attivi e cessati dal
 * 1900), province e stati esteri, dalle fonti ufficiali (REG-879).
 *
 * Uso (dalla radice del repo):
 *   node scripts/geo/build-italian-places.mjs              # scarica le fonti
 *   node scripts/geo/build-italian-places.mjs --dir <dir>  # usa file già scaricati, con i nomi di SOURCES
 *
 * Fonti:
 *   - ANPR, archivio storico dei comuni (codice catastale, date di validità, sigla provincia): la base
 *   - ANPR, tabella 2 stati esteri (codice Z dell'Agenzia delle Entrate, date, uso per nascita/residenza)
 *   - ISTAT, elenco comuni attuali: nomi con maiuscole e accenti, nomi delle province
 *   - ISTAT, elenco comuni soppressi: il comune in cui è confluito un comune soppresso («oggi …»)
 *
 * Richiede `unzip` (macOS e Linux). Nessuna dipendenza npm.
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SOURCES = {
  anprComuni: {
    url: 'https://www.anpr.interno.it/wp-content/uploads/ANPR_archivio_comuni.csv',
    file: 'ANPR_archivio_comuni.csv',
  },
  anprStati: {
    url: 'https://www.anpr.interno.it/wp-content/uploads/tabella_2_statiesteri.xlsx',
    file: 'tabella_2_statiesteri.xlsx',
  },
  istatComuni: {
    url: 'https://www.istat.it/storage/codici-unita-amministrative/Elenco-comuni-italiani.csv',
    file: 'Elenco-comuni-italiani.csv',
  },
  istatSoppressi: {
    url: 'https://www.istat.it/storage/codici-unita-amministrative/Elenco-comuni-soppressi.zip',
    file: 'Elenco-comuni-soppressi.zip',
  },
};

/** I comuni cessati prima di questa data non servono (nessun allievo è nato lì). */
const CESSATI_DAL = '1900-01-01';
const OPEN_END = '9999-12-31';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = join(ROOT, 'lib/geo/data/italian-places.json');

const args = process.argv.slice(2);
const localDir = args.includes('--dir') ? resolve(args[args.indexOf('--dir') + 1]) : null;

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

const load = async (key) => {
  const src = SOURCES[key];
  if (localDir) return readFileSync(join(localDir, src.file));
  console.log(`Scarico ${src.url}`);
  const res = await fetch(src.url);
  if (!res.ok) throw new Error(`${src.url}: HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
};

/** CSV con virgolette doppie; `sep` = separatore. */
const parseCsv = (text, sep) => {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else quoted = false;
      } else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += ch;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
};

const toObjects = (rows) => {
  const [header, ...body] = rows;
  return body.map((r) => Object.fromEntries(header.map((h, i) => [h.trim(), (r[i] ?? '').trim()])));
};

/** Prima foglio di un xlsx come righe (solo stringhe e numeri). */
const readXlsx = (buf, work) => {
  const path = join(work, 'sheet.xlsx');
  writeFileSync(path, buf);
  const dir = join(work, 'xlsx');
  execFileSync('unzip', ['-qo', path, '-d', dir]);
  const decode = (s) =>
    s
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&amp;/g, '&');
  const shared = existsSync(join(dir, 'xl/sharedStrings.xml'))
    ? [...readFileSync(join(dir, 'xl/sharedStrings.xml'), 'utf8').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) =>
        decode(m[1].replace(/<[^>]+>/g, ''))
      )
    : [];
  const sheet = readFileSync(join(dir, 'xl/worksheets/sheet1.xml'), 'utf8');
  const colIndex = (letters) => [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
  const rows = [];
  for (const r of sheet.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const row = [];
    for (const c of r[1].matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const v = c[3]?.match(/<v>([\s\S]*?)<\/v>/)?.[1] ?? c[3]?.match(/<t[^>]*>([\s\S]*?)<\/t>/)?.[1] ?? '';
      row[colIndex(c[1])] = /t="s"/.test(c[2]) && v !== '' ? shared[Number(v)] : decode(v);
    }
    rows.push(Array.from(row, (x) => x ?? ''));
  }
  return rows;
};

/** «ABANO TERME», «Cantù», «CANTU'» → «ABANOTERME», «CANTU», «CANTU». */
const nameKey = (s) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z]/g, '');

const LOWER_WORDS = new Set(['di', 'del', 'della', 'dei', 'degli', 'delle', 'da', 'dal', 'in', 'sul', 'sulla', 'sui', 'e', 'al', 'alla', 'ai', 'con', 'de', 'd', 'l', 'nel', 'nella', 'sopra', 'sotto']);
/** Per i nomi solo in maiuscolo (comuni cessati non presenti in ISTAT). */
const titleCase = (upper) => {
  const accented = upper.replace(/([AEIOU])'(?=\s|$)/g, (_, v) => ({ A: 'À', E: 'È', I: 'Ì', O: 'Ò', U: 'Ù' })[v]);
  return accented
    .toLowerCase()
    .split(/(\s+|-|')/)
    .map((w, i) => (i > 0 && LOWER_WORDS.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join('');
};

const isoDate = (s) => {
  const m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : s.slice(0, 10);
};

const main = async () => {
  const work = mkdtempSync(join(tmpdir(), 'geo-'));
  try {
    const raw = {};
    for (const key of Object.keys(SOURCES)) raw[key] = await load(key);

    // --- ISTAT: comuni attuali e province
    const istatRows = parseCsv(raw.istatComuni.toString('latin1'), ';');
    const [istatHeader] = istatRows;
    const col = (label) => istatHeader.findIndex((h) => h.trim().startsWith(label));
    const iCode = col('Codice Comune formato alfanumerico');
    const iNameIt = col('Denominazione in italiano');
    const iNameOther = col('Denominazione altra lingua');
    const iSigla = col('Sigla automobilistica');
    const iProvName = col("Denominazione dell'Unità territoriale sovracomunale");
    const iRegion = col('Denominazione Regione');
    const iCatastale = col('Codice Catastale del comune');
    if ([iCode, iNameIt, iNameOther, iSigla, iProvName, iRegion].some((i) => i < 0)) {
      throw new Error('Colonne ISTAT comuni cambiate: aggiornare lo script');
    }
    const istatByCode = new Map();
    const istatByCatastale = new Map();
    const province = new Map();
    for (const r of istatRows.slice(1)) {
      const entry = { name: r[iNameIt].trim(), other: r[iNameOther].trim() };
      istatByCode.set(r[iCode].trim(), entry);
      if (iCatastale >= 0) istatByCatastale.set(r[iCatastale].trim(), entry);
      const sigla = r[iSigla].trim();
      if (sigla && !province.has(sigla)) {
        province.set(sigla, { sigla, nome: r[iProvName].trim(), regione: r[iRegion].trim() });
      }
    }

    // --- ISTAT: comuni soppressi → comune associato alla variazione
    const soppDir = join(work, 'sopp');
    writeFileSync(join(work, 'sopp.zip'), raw.istatSoppressi);
    execFileSync('unzip', ['-qo', join(work, 'sopp.zip'), '-d', soppDir]);
    const findCsv = (dir) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        if (e.isDirectory()) {
          const f = findCsv(p);
          if (f) return f;
        } else if (e.name.toLowerCase().endsWith('.csv')) return p;
      }
      return null;
    };
    const soppCsv = findCsv(soppDir);
    if (!soppCsv) throw new Error('CSV dei comuni soppressi non trovato nello zip ISTAT');
    const soppressi = toObjects(parseCsv(readFileSync(soppCsv).toString('latin1'), ';'));
    const successorsByIstat = new Map();
    const soppNames = new Map();
    for (const s of soppressi) {
      const code = s['Codice Comune'];
      const target = s['Codice del Comune associato alla variazione'];
      if (!code) continue;
      soppNames.set(`${code}|${nameKey(s['Denominazione Comune'])}`, s['Denominazione Comune']);
      if (!target) continue;
      if (!successorsByIstat.has(code)) successorsByIstat.set(code, new Set());
      successorsByIstat.get(code).add(target);
    }

    // --- ANPR: comuni
    const anpr = toObjects(parseCsv(raw.anprComuni.toString('utf8'), ','));
    const active = anpr.filter((c) => c.STATO === 'A');
    const activeByIstat = new Map(active.map((c) => [c.CODISTAT, c]));
    const activeByCatastale = new Map(active.map((c) => [c.CODCATASTALE, c]));

    const resolveSuccessor = (c) => {
      // Stesso codice catastale ancora attivo: è un cambio di nome.
      const same = activeByCatastale.get(c.CODCATASTALE);
      if (same) return same.CODCATASTALE;
      // Altrimenti si segue la catena ISTAT fino a un comune attivo.
      let code = c.CODISTAT;
      for (let i = 0; i < 10; i += 1) {
        const targets = successorsByIstat.get(code);
        if (!targets || targets.size !== 1) return null; // nessuna o più destinazioni (scorporo)
        code = [...targets][0];
        const hit = activeByIstat.get(code);
        if (hit) return hit.CODCATASTALE;
      }
      return null;
    };

    const displayName = (c) => {
      const fromIstat =
        c.STATO === 'A'
          ? istatByCode.get(c.CODISTAT) ?? istatByCatastale.get(c.CODCATASTALE)
          : null;
      if (fromIstat && nameKey(fromIstat.name) === nameKey(c.DENOMINAZIONE_IT)) return fromIstat;
      const sopp = soppNames.get(`${c.CODISTAT}|${nameKey(c.DENOMINAZIONE_IT)}`);
      if (sopp) return { name: sopp, other: '' };
      return { name: titleCase(c.DENOMINAZIONE_IT), other: c.ALTRADENOMINAZIONE ? titleCase(c.ALTRADENOMINAZIONE) : '' };
    };

    const comuni = [];
    let withoutSuccessor = 0;
    for (const c of anpr) {
      const isActive = c.STATO === 'A';
      const validTo = isActive ? null : c.DATACESSAZIONE;
      if (!isActive && (!validTo || validTo < CESSATI_DAL)) continue;
      if (!/^[A-Z]\d{3}$/.test(c.CODCATASTALE)) continue;
      const { name, other } = displayName(c);
      let successor = null;
      if (!isActive) {
        successor = resolveSuccessor(c);
        if (!successor) withoutSuccessor += 1;
      }
      comuni.push([
        c.CODCATASTALE,
        c.CODISTAT,
        name,
        other || null,
        c.SIGLAPROVINCIA || null,
        c.DATAISTITUZIONE || null,
        validTo === OPEN_END ? null : validTo,
        successor,
      ]);
    }
    // Righe cessate solo per un cambio di provincia o di codice ISTAT (es. MI → LO
    // nel 1992): ereditano l'«oggi» della riga successiva con lo stesso catastale.
    const rowsByCatastale = new Map();
    for (const row of comuni) {
      if (!rowsByCatastale.has(row[0])) rowsByCatastale.set(row[0], []);
      rowsByCatastale.get(row[0]).push(row);
    }
    for (const rows of rowsByCatastale.values()) {
      rows.sort((a, b) => (b[5] ?? '').localeCompare(a[5] ?? '')); // dalla più recente
      let inherited = null;
      for (const row of rows) {
        if (row[6] === null) inherited = row[0];
        else if (row[7]) inherited = row[7];
        else if (inherited) {
          row[7] = inherited;
          withoutSuccessor -= 1;
        }
      }
    }

    comuni.sort((a, b) => a[2].localeCompare(b[2], 'it') || (a[5] ?? '').localeCompare(b[5] ?? ''));

    // --- ANPR: stati esteri
    const statiRows = readXlsx(raw.anprStati, work);
    const [sh, ...statiBody] = statiRows;
    const s = (label) => sh.indexOf(label);
    const need = ['CODAT', 'DENOMINAZIONE', 'DENOMINAZIONEISTAT', 'DATAINIZIOVALIDITA', 'DATAFINEVALIDITA', 'CODISO3166_1_ALPHA3', 'NASCITA', 'RESIDENZA', 'TIPO'];
    if (need.some((n) => s(n) < 0)) throw new Error('Colonne ANPR stati esteri cambiate: aggiornare lo script');
    const stati = [];
    for (const r of statiBody) {
      const code = (r[s('CODAT')] ?? '').trim();
      if (!/^Z\d{3}$/.test(code)) continue;
      const end = isoDate(r[s('DATAFINEVALIDITA')] ?? '');
      stati.push([
        code,
        (r[s('DENOMINAZIONEISTAT')] || titleCase(r[s('DENOMINAZIONE')] ?? '')).trim(),
        (r[s('CODISO3166_1_ALPHA3')] ?? '').trim() || null,
        isoDate(r[s('DATAINIZIOVALIDITA')] ?? '') || null,
        end && end !== OPEN_END ? end : null,
        r[s('NASCITA')] === 'S',
        r[s('RESIDENZA')] === 'S',
        (r[s('TIPO')] ?? '').trim() || null,
      ]);
    }
    stati.sort((a, b) => a[1].localeCompare(b[1], 'it'));

    const data = {
      generatedBy: 'scripts/geo/build-italian-places.mjs',
      sources: Object.fromEntries(
        Object.entries(SOURCES).map(([k, v]) => [k, { url: v.url, sha256: sha256(raw[k]) }])
      ),
      columns: {
        comuni: ['catastale', 'istat', 'nome', 'altraDenominazione', 'siglaProvincia', 'validoDal', 'validoAl', 'catastaleOggi'],
        stati: ['codice', 'nome', 'iso3', 'validoDal', 'validoAl', 'nascita', 'residenza', 'tipo'],
      },
      province: [...province.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'it')),
      comuni,
      stati,
    };
    mkdirSync(dirname(OUT), { recursive: true });
    writeFileSync(OUT, `${JSON.stringify(data)}\n`);
    console.log(
      `Comuni: ${comuni.length} (${active.length} attivi; ${withoutSuccessor} cessati senza «oggi»). ` +
        `Province: ${province.size}. Stati esteri: ${stati.length}.`
    );
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
};

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
