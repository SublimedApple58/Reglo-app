#!/usr/bin/env node
/**
 * Estrae i WSDL dei web service «Prenota Patente» della Motorizzazione dalle
 * specifiche ufficiali MIT (docx v1.1), dove sono incorporati come oggetti OLE.
 *
 * Uso (dalla radice del repo):
 *   node scripts/motorizzazione/extract-wsdl.mjs              # scarica il docx dal sito MIT
 *   node scripts/motorizzazione/extract-wsdl.mjs --docx <file> # usa una copia locale
 *   node scripts/motorizzazione/extract-wsdl.mjs --check      # non scrive: dice se i file nel repo sono allineati
 *
 * Scrive in lib/integrations/motorizzazione/specs/:
 *   wsdl/<percorso del servizio>.wsdl  (testo identico a quello incorporato)
 *   manifest.json                       (fonte, impronte, operazioni)
 *
 * Il nome di ogni file è il percorso dopo `/services/` nel `soap:address`
 * del WSDL, cioè quello da chiamare (es. `gestioneCertificatoMedico/…`).
 * L'indirizzo nel WSDL è interno al Ministero: non va MAI usato per chiamare.
 * Richiede `unzip` (presente su macOS e Linux). Nessuna dipendenza npm.
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SOURCE = {
  title: 'MIT-EP06-MUT-RichiestaPatenti_SpecificheWebServices v1.1 (marzo 2023)',
  url: 'https://www.mit.gov.it/nfsmitgov/files/media/documentazione/2023-03/MIT-EP06-MUT-RichiestaPatenti_SpecificheWebServices.1.1.docx',
  sha256: 'faa04e904636c0067e55cc46cb474c223519ab70a8efc5a08fc6575f22ca4547',
};

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = join(ROOT, 'lib/integrations/motorizzazione/specs');
const WSDL_DIR = join(OUT, 'wsdl');

const args = process.argv.slice(2);
const argValue = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const checkOnly = args.includes('--check');

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

const loadDocx = async (work) => {
  const local = argValue('--docx');
  if (local) return readFileSync(resolve(local));
  console.log(`Scarico ${SOURCE.url}`);
  const res = await fetch(SOURCE.url);
  if (!res.ok) throw new Error(`Download fallito: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  writeFileSync(join(work, 'spec.docx'), buf);
  return buf;
};

const extractWsdl = (bin) => {
  const start = bin.indexOf('<?xml');
  const endTag = '</wsdl:definitions>';
  const end = bin.indexOf(endTag);
  if (start < 0 || end < 0 || end < start) return null;
  return bin.subarray(start, end + endTag.length);
};

const servicePathOf = (xml) => {
  const addresses = [...xml.matchAll(/<soap:address\s+location="([^"]+)"/g)].map((m) => m[1]);
  if (addresses.length !== 1) throw new Error(`Attesi 1 soap:address, trovati ${addresses.length}`);
  const m = addresses[0].match(/\/services\/(.+?)\/?$/);
  if (!m) throw new Error(`soap:address senza /services/: ${addresses[0]}`);
  return { path: m[1], addressInWsdl: addresses[0] };
};

const unique = (values) => [...new Set(values)];

const main = async () => {
  const work = mkdtempSync(join(tmpdir(), 'mit-wsdl-'));
  try {
    const docx = await loadDocx(work);
    const docxHash = sha256(docx);
    if (docxHash !== SOURCE.sha256) {
      console.warn(
        `⚠️  Impronta del docx diversa da quella attesa (${docxHash}).\n` +
          '   Il Ministero potrebbe aver pubblicato una versione nuova: controlla il diff e aggiorna SOURCE.'
      );
    }
    const docxPath = join(work, 'spec.docx');
    if (!existsSync(docxPath)) writeFileSync(docxPath, docx);
    execFileSync('unzip', ['-qo', docxPath, 'word/embeddings/*', '-d', work]);

    const embDir = join(work, 'word/embeddings');
    const bins = readdirSync(embDir)
      .filter((f) => f.endsWith('.bin'))
      .sort((a, b) => Number(a.match(/\d+/)?.[0]) - Number(b.match(/\d+/)?.[0]));

    const services = new Map();
    let identicalDuplicates = 0;
    for (const bin of bins) {
      const raw = extractWsdl(readFileSync(join(embDir, bin)));
      if (!raw) continue;
      const xml = raw.toString('utf8');
      const { path, addressInWsdl } = servicePathOf(xml);
      const hash = sha256(raw);
      const previous = services.get(path);
      if (previous) {
        if (previous.sha256 === hash) {
          identicalDuplicates += 1;
          continue;
        }
        throw new Error(`Due WSDL diversi per lo stesso servizio ${path} (${previous.embeddedAs}, ${bin})`);
      }
      services.set(path, {
        path,
        file: `wsdl/${path}.wsdl`,
        sha256: hash,
        embeddedAs: bin,
        addressInWsdl,
        operations: unique([...xml.matchAll(/<wsdl:operation name="([^"]+)"/g)].map((m) => m[1])),
        requestElements: unique([...xml.matchAll(/<element name="([^"]+Request)"/g)].map((m) => m[1])),
        responseElements: unique([...xml.matchAll(/<element name="([^"]+Response)"/g)].map((m) => m[1])),
        raw,
      });
    }

    const sorted = [...services.values()].sort((a, b) => a.path.localeCompare(b.path));
    const manifest = {
      source: { ...SOURCE, sha256: docxHash },
      generatedBy: 'scripts/motorizzazione/extract-wsdl.mjs',
      note: "L'indirizzo nei WSDL (addressInWsdl) è interno al Ministero: non usarlo mai per chiamare.",
      count: sorted.length,
      identicalDuplicatesSkipped: identicalDuplicates,
      services: sorted.map(({ raw: _raw, ...rest }) => rest),
    };
    const manifestText = `${JSON.stringify(manifest, null, 2)}\n`;

    if (checkOnly) {
      const problems = [];
      const current = existsSync(join(OUT, 'manifest.json')) ? readFileSync(join(OUT, 'manifest.json'), 'utf8') : '';
      if (current !== manifestText) problems.push('manifest.json diverso');
      for (const s of sorted) {
        const p = join(OUT, s.file);
        if (!existsSync(p) || sha256(readFileSync(p)) !== s.sha256) problems.push(`${s.file} mancante o diverso`);
      }
      if (problems.length) {
        console.error(`Non allineato:\n- ${problems.join('\n- ')}`);
        process.exit(1);
      }
      console.log(`Allineato: ${sorted.length} WSDL.`);
      return;
    }

    rmSync(WSDL_DIR, { recursive: true, force: true });
    for (const s of sorted) {
      const p = join(OUT, s.file);
      mkdirSync(dirname(p), { recursive: true });
      writeFileSync(p, s.raw);
    }
    writeFileSync(join(OUT, 'manifest.json'), manifestText);
    console.log(
      `Scritti ${sorted.length} WSDL (${identicalDuplicates} doppioni identici saltati) in ${relative(ROOT, OUT)}`
    );
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
};

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
