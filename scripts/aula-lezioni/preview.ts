/**
 * Piano 008 — anteprime per la lettura di Tiziano, generate dai file del repo:
 *   - lezione di studio «a passi» (impaginazione B approvata) per ogni tema
 *     `format: "studio-v2"` dell'argomento;
 *   - lezione in aula (content/aula-lezioni/chNN.json), slide su palco 16:9 di Aula.
 * Scrive in /tmp/hiro-anteprime/aula-lezioni/pilota/ (fuori dal repo).
 *
 * Uso: npx tsx scripts/aula-lezioni/preview.ts --chapter 2 [--out <dir>]
 */
import { existsSync } from 'fs';
import { copyFile, mkdir, readFile, readdir, writeFile } from 'fs/promises';
import { homedir } from 'os';
import { basename, join } from 'path';
import { type AulaLesson, aulaSourceList, checkAulaLesson } from '../../lib/aula/lesson-content';
import type { DraftBlock, TheoryDraft } from '../../lib/autoscuole/quiz-theory-gate';
import type { ChapterProposal } from '../quiz-theory/topics';

const REPO = join(__dirname, '../..');
const TPL = join(__dirname, 'preview');
const IMAGES_DIR = process.env.QUIZ_IMAGES_DIR ?? join(homedir(), 'Developer/reglo/reglo/data/quiz-raw/avalla/public/images');
const arg = (n: string) => {
  const i = process.argv.indexOf(n);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const readJson = async <T,>(p: string) => JSON.parse(await readFile(p, 'utf-8')) as T;

type SourceMeta = { slug: string; ref: string };
let SOURCES: Map<string, SourceMeta>;
const images = new Set<string>();
const img = (r2Key: string, prefix: string) => {
  images.add(basename(r2Key));
  return `${prefix}img/${basename(r2Key)}`;
};

/** «CdS artt. 147, 148 · Regolamento art. 87»: riferimenti raggruppati per atto. */
function sourceLine(refs: { source: string; ref: string }[]): string {
  const byAct = new Map<string, string[]>();
  for (const r of refs) {
    const full = SOURCES.get(r.source)?.ref ?? r.source;
    const act = full.startsWith('D.Lgs. 285/1992') ? 'CdS' : full.startsWith('D.P.R. 495/1992') ? 'Regolamento' : full.replace(/ art\..*$/, '');
    const num = (r.ref.match(/art\.\s*(\d+)/) ?? full.match(/art\.\s*(\d+)/))?.[1];
    const list = byAct.get(act) ?? [];
    if (num && !list.includes(num)) list.push(num);
    byAct.set(act, list);
  }
  return [...byAct.entries()]
    .map(([act, nums]) => (nums.length ? `${act} ${nums.length > 1 ? 'artt.' : 'art.'} ${nums.sort((a, b) => +a - +b).join(', ')}` : act))
    .join(' · ');
}

function studyPages(d: TheoryDraft, kicker: string): { names: string[]; pages: string } {
  const sections: { title: string; blocks: DraftBlock[] }[] = [{ title: '', blocks: [] }];
  for (const b of d.blocks) {
    if (b.type === 'heading') sections.push({ title: String(b.text), blocks: [] });
    else sections[sections.length - 1].blocks.push(b);
  }
  const names = sections.map((s, i) => (i === 0 ? 'Cosa sono' : s.title));
  const body = (blocks: DraftBlock[]) => {
    let html = '';
    let signs: string[] = [];
    const flush = () => {
      if (signs.length) html += `<div class="signRow">${signs.join('')}</div>`;
      signs = [];
    };
    let prose: string[] = [];
    const flushProse = () => {
      if (prose.length) html += `<div class="prose">${prose.join('')}</div>`;
      prose = [];
    };
    for (const b of blocks) {
      if (b.type === 'sign' || b.type === 'image') {
        flushProse();
        const name = String(b.type === 'sign' ? b.name : b.caption ?? '');
        const src = img(String(b.r2Key), '../');
        const expl = b.type === 'sign' && b.explanation ? ` data-text="${esc(String(b.explanation))}"` : '';
        signs.push(`<button class="sign" data-img="${src}" data-name="${esc(name)}"${expl}><span class="signTile"><img src="${src}" alt=""></span><span class="signName">${esc(name)}</span></button>`);
      } else {
        flush();
        if (b.type === 'text') prose.push(`<p>${esc(String(b.text))}</p>`);
        else if (b.type === 'bullets') {
          flushProse();
          html += `<ol>${(b.items as string[]).map((i) => `<li>${esc(i)}</li>`).join('')}</ol>`;
        }
      }
    }
    flushProse();
    flush();
    return html;
  };
  const refs = [...(d.claims ?? []), ...d.blocks.flatMap((b) => (b.type === 'rule' ? [b.source as { source: string; ref: string }] : []))];
  const pages = sections
    .map((s, i) => {
      const last = i === sections.length - 1;
      const head = i === 0 ? `<p class="n">${esc(kicker)}</p><h1>${esc(d.title)}</h1>` : '';
      const inner = last && s.title === 'Ricorda'
        ? `<div class="ricorda"><h2>Ricorda</h2>${body(s.blocks)}</div><p class="sources">Fonti: ${esc(sourceLine(refs))} · testo non ufficiale, fonte Normattiva</p>`
        : `${head}${i ? `<h2>${esc(s.title)}</h2>` : ''}${body(s.blocks)}`;
      return `      <article class="page">${inner}</article>`;
    })
    .join('\n');
  return { names, pages };
}

function slideHtml(s: AulaLesson['slides'][number], n: number, l: AulaLesson): string {
  const k = (i: number) => `style="--k:${i}"`;
  let inner = '';
  if (s.kind === 'cover') {
    inner = `<div class="slide cover"><h1 class="in">${esc(s.title)}</h1>${s.text ? `<div class="slideTexts"><p class="slideText in" ${k(1)}>${esc(s.text)}</p></div>` : ''}${figs(s, 2)}</div>`;
  } else if (s.kind === 'quiz') {
    inner = `<div class="slide quizSlide"><h1 class="in">${esc(s.title)}</h1>${s.text ? `<div class="slideTexts"><p class="slideText in" ${k(1)}>${esc(s.text)}</p></div>` : ''}</div>`;
  } else {
    const text = s.text ? `<div class="slideTexts"><p class="slideText in" ${k(1)}>${esc(s.text)}</p></div>` : '';
    const points = s.points ? `<ul class="slidePoints">${s.points.map((p, i) => `<li class="in" ${k(i + 1)}>${esc(p)}</li>`).join('')}</ul>` : '';
    inner = `<div class="slide"><h1 class="in">${esc(s.title)}</h1>${text}${points}${figs(s, 2)}</div>`;
  }
  const byId = new Map(l.claims.map((c) => [c.id, c]));
  const refs = (s.claims ?? []).map((id) => byId.get(id)!).filter(Boolean);
  const src = refs.length ? `<p class="src">Fonti della slide: ${esc(sourceLine(refs))}</p>` : '';
  return `  <section class="item"><p class="num">${n}</p><div class="frame"><div class="stage">${inner}</div></div>${src}</section>`;
}

function figs(s: AulaLesson['slides'][number], from: number): string {
  const list = [...(s.figures ?? [])];
  if (s.scene && s.scene.startsWith('quiz/images/') && !list.some((f) => f.r2Key === s.scene)) list.push({ r2Key: s.scene, name: '' });
  if (!list.length) return '';
  return `<div class="slideImgs">${list
    .map((f, i) => `<figure class="slideImg inPop" style="--k:${from + i}"><div><img src="${img(f.r2Key, '')}" alt=""></div>${f.name ? `<figcaption>${esc(f.name)}</figcaption>` : ''}</figure>`)
    .join('')}</div>`;
}

async function main() {
  const chapter = Number(arg('--chapter'));
  if (!chapter) throw new Error('--chapter <n>');
  const nn = String(chapter).padStart(2, '0');
  const out = arg('--out') ?? '/tmp/hiro-anteprime/aula-lezioni/pilota';
  await mkdir(join(out, 'studio'), { recursive: true });
  await mkdir(join(out, 'img'), { recursive: true });
  SOURCES = new Map();
  for (const f of (await readdir(join(REPO, 'content/quiz-theory/sources'))).filter((x) => x.endsWith('.json'))) {
    const s = await readJson<SourceMeta>(join(REPO, 'content/quiz-theory/sources', f));
    SOURCES.set(s.slug, s);
  }
  const proposal = await readJson<ChapterProposal & { intro?: { title: string } }>(join(REPO, `content/quiz-theory/topics/ch${nn}.json`));
  const kicker = proposal.intro?.title ?? `Argomento ${chapter}`;

  const studyTpl = await readFile(join(TPL, 'study.html'), 'utf-8');
  const done: string[] = [];
  for (const t of proposal.topics) {
    const p = join(REPO, 'content/quiz-theory/drafts', `${t.slug}.json`);
    if (!existsSync(p)) continue;
    const d = await readJson<TheoryDraft>(p);
    if (d.format !== 'studio-v2') continue;
    const { names, pages } = studyPages(d, kicker);
    const html = studyTpl
      .replaceAll('{{TITLE}}', esc(d.title))
      .replace('{{KICKER}}', esc(kicker))
      .replace('{{NAMES}}', JSON.stringify(names))
      .replace('{{PAGES}}', pages);
    await writeFile(join(out, 'studio', `${t.slug}.html`), html);
    done.push(t.slug);
  }
  await copyFile(join(TPL, 'common.css'), join(out, 'common.css'));
  await copyFile(join(TPL, 'sheet.js'), join(out, 'sheet.js'));

  const aulaPath = join(REPO, `content/aula-lezioni/ch${nn}.json`);
  if (existsSync(aulaPath)) {
    const codes = [...new Set(proposal.topics.flatMap((t) => t.codes))];
    const { lesson, errors } = checkAulaLesson(await readJson<unknown>(aulaPath), { chapterCodes: codes });
    if (!lesson) throw new Error(`ch${nn}.json non valido: ${errors.join('; ')}`);
    const tpl = await readFile(join(TPL, 'aula.html'), 'utf-8');
    const sources = aulaSourceList(lesson);
    const html = tpl
      .replaceAll('{{TITLE}}', esc(lesson.title))
      .replace('{{META}}', `${lesson.slides.length} slide`)
      .replace('{{SLIDES}}', lesson.slides.map((s, i) => slideHtml(s, i + 1, lesson)).join('\n'))
      .replace('{{SOURCES}}', `${esc(sourceLine(sources))} · testo non ufficiale, fonte Normattiva`);
    await writeFile(join(out, `aula-ch${nn}.html`), html);
  }
  for (const f of images) {
    const from = join(IMAGES_DIR, f);
    if (existsSync(from)) await copyFile(from, join(out, 'img', f));
  }
  console.log(`Anteprime in ${out}: ${done.length} temi di studio${existsSync(aulaPath) ? ', lezione in aula' : ''}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
