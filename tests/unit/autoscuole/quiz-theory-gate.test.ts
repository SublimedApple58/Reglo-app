import {
  type GateQuestion,
  type SourceText,
  type TheoryDraft,
  checkQuotes,
  checkStructure,
  checkStudyShape,
  evaluateGate,
  supportItems,
  evidenceInLesson,
  hintOverlap,
  lessonParts,
} from '@/lib/autoscuole/quiz-theory-gate';
import { extractMitAct } from '@/lib/autoscuole/quiz-theory-text';

const SOURCES = new Map<string, SourceText>([
  ['reg-art-85', { slug: 'reg-art-85', textHash: 'h85', text: '2. Il segnale DOSSO (fig. II.2) deve essere usato per presegnalare una anomalia altimetrica convessa della strada che limita la visibilità.' }],
  ['dlgs-59-2011-all-2', { slug: 'dlgs-59-2011-all-2', textHash: 'hdl', text: '2.1.3. tenuta di strada del veicolo in curva' }],
]);

const draft = (over: Partial<TheoryDraft> = {}): TheoryDraft => ({
  topicSlug: 'dosso',
  chapterNumber: 2,
  title: 'Dosso',
  blocks: [
    { type: 'sign', r2Key: 'quiz/images/002.gif', name: 'Dosso' },
    {
      type: 'rule',
      text: 'Il segnale dosso presegnala una strada convessa che limita la visibilità.',
      source: { source: 'reg-art-85', ref: 'art. 85 c. 2', quote: 'presegnalare una anomalia altimetrica convessa della strada che limita la visibilità' },
    },
    { type: 'text', text: 'Prima del dosso non si sorpassa.' },
  ],
  ...over,
});

const QUESTIONS: GateQuestion[] = [
  { id: 1, code: '02003', text: 'Il segnale raffigurato preannuncia un dosso', image: 'quiz/images/002.gif', answer: true },
  { id: 2, code: '02004', text: 'Si può sorpassare sul dosso', answer: false },
];

describe('quiz-theory-gate', () => {
  it('lessonParts: immagini con la loro didascalia, fonti escluse', () => {
    const parts = lessonParts(draft());
    expect(parts[1]).toEqual({ kind: 'image', r2Key: 'quiz/images/002.gif', label: 'Segnale: Dosso' });
    expect(JSON.stringify(parts)).not.toContain('art. 85');
  });

  it('checkStructure: tema da listato senza rule e con il punto del programma', () => {
    expect(checkStructure(draft())).toEqual([]);
    const listato = checkStructure(draft({ basis: 'listato' }));
    expect(listato.some((i) => i.includes('blocco rule'))).toBe(true);
    expect(listato.some((i) => i.includes('programRefs'))).toBe(true);
  });

  it('checkQuotes: citazioni delle rule e del programma cercate nello snapshot', () => {
    const q = checkQuotes(
      draft({ programRefs: [{ source: 'dlgs-59-2011-all-2', ref: '2.1.3', quote: 'tenuta di strada del veicolo in curva' }] }),
      SOURCES,
    );
    expect(q.map((x) => [x.index, x.found])).toEqual([[1, true], [null, true]]);
    const missing = checkQuotes(
      draft({ blocks: [{ type: 'rule', text: 'x', source: { source: 'cds-art-999', ref: 'art. 999', quote: 'testo che non esiste' } }] }),
      SOURCES,
    );
    expect(missing[0]).toMatchObject({ found: false, problem: 'fonte senza snapshot' });
  });

  it('hintOverlap: trova le sequenze di 8 parole copiate', () => {
    const copied = hintOverlap('Il dosso è una anomalia convessa della strada che limita molto la visibilità.', [
      'Spiegazione: anomalia convessa della strada che limita molto la visibilità per chi guida.',
    ]);
    expect(copied.length).toBeGreaterThan(0);
    // Le stesse parole sono in una fonte ammessa (domanda ministeriale): non è copia.
    expect(
      hintOverlap('Il dosso è una anomalia convessa della strada che limita molto la visibilità.', [
        'Spiegazione: anomalia convessa della strada che limita molto la visibilità per chi guida.',
      ], ['Il segnale indica una anomalia convessa della strada che limita molto la visibilità']),
    ).toEqual([]);
    expect(hintOverlap('Testo del tutto diverso e originale scritto da noi oggi', ['Altro testo di terzi'])).toEqual([]);
  });

  it('evidenceInLesson: testo letterale o didascalia di un\'immagine', () => {
    const parts = lessonParts(draft());
    expect(evidenceInLesson('Prima del dosso non si sorpassa', parts)).toBe(true);
    expect(evidenceInLesson('Segnale: Dosso', parts)).toBe(true);
    expect(evidenceInLesson("Il Codice vieta l'inversione", parts)).toBe(false);
    expect(evidenceInLesson('Segnale: Dosso | Prima del dosso non si sorpassa', parts)).toBe(true);
    expect(evidenceInLesson('Il segnale dosso presegnala una strada convessa. Prima del dosso non si sorpassa', parts)).toBe(true);
    expect(evidenceInLesson('Segnale: Dosso | frase inventata dal verificatore', parts)).toBe(false);
  });

  const base = () => ({
    draft: draft(),
    checkedAt: new Date('2026-12-17T10:00:00Z'),
    structure: [],
    quotes: checkQuotes(draft(), SOURCES),
    copied: [],
    questions: QUESTIONS,
  });

  it('evaluateGate: passa con domande coperte, citazioni trovate e sostenute', () => {
    const r = evaluateGate({
      ...base(),
      verifier: {
        model: 'test',
        answers: [
          { id: 1, answer: 'V', evidence: 'Segnale: Dosso' },
          { id: 2, answer: 'F', evidence: 'Prima del dosso non si sorpassa' },
        ],
        support: [{ index: 1, supported: true, note: '' }],
      },
    });
    expect(r.passed).toBe(true);
    expect(r.questions).toMatchObject({ ok: 2, total: 2 });
    expect(r.support).toMatchObject({ ok: 1, total: 1 });
    expect(r.failures).toEqual([]);
  });

  it('evaluateGate: «?», risposta senza appiglio o regola non sostenuta = bozza', () => {
    const r = evaluateGate({
      ...base(),
      verifier: {
        model: 'test',
        answers: [
          { id: 1, answer: '?', evidence: 'la lezione non dice' },
          { id: 2, answer: 'F', evidence: 'lo so dal Codice' },
        ],
        support: [{ index: 1, supported: false, note: 'aggiunge «solo»' }],
      },
    });
    expect(r.passed).toBe(false);
    expect(r.questions?.misses.map((m) => m.reason)).toEqual(['la lezione non basta', 'passo citato non presente nella lezione']);
    expect(r.support?.notSupported).toEqual([{ index: 1, note: 'aggiunge «solo»' }]);
  });

  it('evaluateGate: senza verificatore resta bozza', () => {
    const r = evaluateGate({ ...base(), verifier: null });
    expect(r.passed).toBe(false);
    expect(r.failures).toContain('verificatore non eseguito');
  });
});

describe('quiz-theory-gate v2 (piano 008)', () => {
  const v2 = (over: Partial<TheoryDraft> = {}): TheoryDraft => ({
    topicSlug: 'dosso',
    chapterNumber: 2,
    title: 'Dosso',
    format: 'studio-v2',
    blocks: [
      { type: 'text', text: 'Il dosso nasconde quello che c\'è dietro.' },
      { type: 'heading', text: 'Cosa fai' },
      { type: 'text', text: 'Prima del dosso non si sorpassa.' },
      { type: 'heading', text: 'Ricorda' },
      { type: 'bullets', items: ['Rallenta.', 'Non sorpassare.'] },
    ],
    claims: [
      { id: 'dosso-visibilita', text: 'Il segnale dosso presegnala una strada convessa che limita la visibilità.', source: 'reg-art-85', ref: 'art. 85 c. 2', quote: 'presegnalare una anomalia altimetrica convessa della strada che limita la visibilità' },
    ],
    ...over,
  });

  it('checkStructure: forma a passi valida', () => {
    expect(checkStructure(v2())).toEqual([]);
  });

  it('checkStudyShape: apertura, «Ricorda» finale, niente tranelli, claims presenti', () => {
    const bad = checkStudyShape({
      blocks: [
        { type: 'heading', text: 'Cosa fai' },
        { type: 'quizTrap', text: 'Attenzione' },
        { type: 'heading', text: 'Fine' },
        { type: 'text', text: 'x' },
      ],
      claims: [],
    });
    expect(bad).toEqual(expect.arrayContaining([
      expect.stringContaining('aprirsi con un testo'),
      expect.stringContaining('«Ricorda»'),
      expect.stringContaining('quizTrap'),
      expect.stringContaining('claims'),
    ]));
  });

  it('checkQuotes e supportItems: i claims si cercano nello snapshot e si giudicano', () => {
    const q = checkQuotes(v2(), SOURCES);
    expect(q).toEqual([expect.objectContaining({ index: 1000, claim: 'dosso-visibilita', found: true })]);
    expect(supportItems(v2()).map((x) => x.label)).toEqual(['affermazione dosso-visibilita']);
  });

  it('segnali: la spiegazione è obbligatoria, entra nella lezione e si giudica', () => {
    const sign = { type: 'sign', r2Key: 'quiz/images/002.gif', name: 'Dosso' };
    const withSign = (b: Record<string, unknown>) => {
      const d = v2();
      return { ...d, blocks: [d.blocks[0], b, ...d.blocks.slice(1)] } as TheoryDraft;
    };
    expect(checkStudyShape(withSign(sign))).toEqual([expect.stringContaining('senza spiegazione')]);
    const ok = withSign({ ...sign, explanation: 'Avvisa di un tratto convesso che limita la visibilità.' });
    expect(checkStructure(ok)).toEqual([]);
    expect(lessonParts(ok)[2]).toMatchObject({ kind: 'image', label: 'Segnale: Dosso. Avvisa di un tratto convesso che limita la visibilità.' });
    const items = supportItems(ok);
    expect(items.map((x) => x.label)).toEqual(['affermazione dosso-visibilita', 'segnale Dosso']);
    expect(items[1]).toMatchObject({ index: 2001 });
    expect(items[1].quote).toContain('Il segnale dosso presegnala');
    const r = evaluateGate({
      draft: ok,
      checkedAt: new Date(0),
      structure: [],
      quotes: checkQuotes(ok, SOURCES),
      copied: [],
      questions: [{ id: 1, code: '02003', text: 'd', answer: false }],
      verifier: {
        model: 'test',
        answers: [{ id: 1, answer: 'F', evidence: 'Prima del dosso non si sorpassa' }],
        support: [{ index: 1000, supported: true, note: '' }, { index: 2001, supported: false, note: 'aggiunge' }],
      },
    });
    expect(r.passed).toBe(false);
    expect(r.support?.notSupported).toEqual([{ index: 2001, sign: 'Dosso', note: 'aggiunge' }]);
  });

  it('evaluateGate: passa al 90% e riporta le domande lasciate al quiz', () => {
    const qs: GateQuestion[] = Array.from({ length: 10 }, (_, i) => ({ id: i + 1, code: '02003', text: `d${i}`, answer: false }));
    const run = (wrong: number) => {
      const d = v2();
      return evaluateGate({
        draft: d,
        checkedAt: new Date(0),
        structure: checkStructure(d),
        quotes: checkQuotes(d, SOURCES),
        copied: [],
        questions: qs,
        verifier: {
          model: 'test',
          answers: qs.map((q, i) => ({ id: q.id, answer: i < wrong ? '?' : 'F', evidence: 'Prima del dosso non si sorpassa' })),
          support: [{ index: 1000, supported: true, note: '' }],
        },
      });
    };
    expect(run(1).passed).toBe(true);
    expect(run(1).questions).toMatchObject({ ok: 9, total: 10, threshold: 0.9 });
    expect(run(2).passed).toBe(false);
    expect(run(2).failures).toContain('domande: 8/10 (serve il 90%)');
  });
});

describe('extractMitAct', () => {
  it('legge il testo dell\'atto e non i blocchi di menu', () => {
    const page = `
      <div class="clearfix text-formatted field field--name-body field__item"><ul class="menu">Contatti</ul></div>
      <h1 class="page-title"><span>Direttiva 335</span></h1>
      <article class="node node--type-normativa">
        <div class="clearfix text-formatted field field--name-body field--type-text-with-summary field__item"><p><br>
        <strong>testo</strong><br>
        in caso di nebbia con visibilita' inferiore a 100 m, limiti non superiori a 50 km/h</p></div>
        <div class="field field--name-field-data-emissione"><div class="field__label">Data emissione</div>
        <div class="field__item">16-02-1993</div></div>
      </article>`;
    const a = extractMitAct(page);
    expect(a.title).toBe('Direttiva 335');
    expect(a.text).toBe("in caso di nebbia con visibilita' inferiore a 100 m, limiti non superiori a 50 km/h");
    expect(a.issuedAt).toBe('1993-02-16');
  });
});
