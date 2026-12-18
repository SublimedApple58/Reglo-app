import { aulaSourceList, aulaSupportItems, checkAulaLesson } from '@/lib/aula/lesson-content';

const lesson = (over: Record<string, unknown> = {}) => ({
  chapterNumber: 2,
  title: 'Segnali di pericolo',
  slides: [
    { id: 'copertina', kind: 'cover', title: 'Segnali di pericolo', text: 'Ti avvisano prima: rallenta e guarda.' },
    { id: 'dosso', kind: 'family', title: 'La strada cambia forma', points: ['Dosso', 'Cunetta'], codes: ['02001', '02002'], claims: ['dosso'], figures: [{ r2Key: 'quiz/images/002.gif', name: 'Dosso' }] },
    { id: 'ricorda', kind: 'recap', title: 'Le 3 cose da ricordare', points: ['Triangolo = pericolo'], claims: ['dosso'] },
    { id: 'quiz', kind: 'quiz', title: 'Quiz in classe' },
  ],
  claims: [{ id: 'dosso', text: 'Il dosso limita la visibilità.', source: 'reg-art-85', ref: 'art. 85 c. 2', quote: 'convessa della strada che limita la visibilità' }],
  ...over,
});

describe('lezione in aula (piano 008)', () => {
  it('lezione valida: nessun errore', () => {
    const r = checkAulaLesson(lesson(), { chapterCodes: ['02001', '02002'], sceneExists: () => true });
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
  });

  it('codici del listato senza slide, affermazioni mancanti, forma sbagliata', () => {
    const l = lesson();
    (l.slides as Record<string, unknown>[]).reverse();
    (l.slides as Record<string, unknown>[])[1].claims = ['nessuna'];
    const r = checkAulaLesson(l, { chapterCodes: ['02001', '02002', '02005'] });
    expect(r.errors).toEqual(expect.arrayContaining([
      expect.stringContaining('copertina'),
      expect.stringContaining('Quiz in classe'),
      expect.stringContaining('affermazione nessuna inesistente'),
      'codici del listato senza slide: 02005',
    ]));
  });

  it('testo e punti insieme non passano', () => {
    const l = lesson();
    (l.slides as Record<string, unknown>[])[1].text = 'Rallenta.';
    expect(checkAulaLesson(l, { chapterCodes: ['02001', '02002'] }).errors.join()).toContain('testo oppure punti');
  });

  it('avvisi: troppe parole a schermo', () => {
    const l = lesson();
    (l.slides as Record<string, unknown>[])[0].text = Array(25).fill('parola').join(' ');
    const r = checkAulaLesson(l, { chapterCodes: ['02001', '02002'] });
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual(['slide copertina: 25 parole a schermo (riferimento 20)']);
  });

  it('coppie per il verificatore e fonti in fondo', () => {
    const l = checkAulaLesson(lesson(), { chapterCodes: ['02001', '02002'] }).lesson!;
    expect(aulaSupportItems(l).map((x) => x.label)).toEqual(['affermazione dosso', 'slide dosso', 'slide ricorda']);
    expect(aulaSourceList(l)).toEqual([{ source: 'reg-art-85', ref: 'art. 85 c. 2' }]);
  });
});
