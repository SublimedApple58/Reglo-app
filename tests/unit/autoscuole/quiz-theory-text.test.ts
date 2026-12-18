import { cleanArticleText, extractNormattivaArticle, splitLeadingHeading, normalizeForQuote, quoteFoundIn, sha256 } from '@/lib/autoscuole/quiz-theory-text';

const CDS_PAGE = `
<input name="dataVigenza" id="date1" type="text" value="17/12/2026" required="true">
<span>Testo in vigore dal:</span> <span id="artInizio">30-7-2010</span>
<h2 class="article-num-akn" id="art_141">Art. 141</h2>
<div class="article-heading-akn"> Velocit&agrave;</div>
<div class="art-commi-div-akn">
<div class="art-comma-div-akn">
<span class="comma-num-akn">1. </span><span class="art_text_in_comma">&Egrave; obbligo del conducente regolare la velocit&agrave;.</span>
</div>
<div class="art-comma-div-akn">
<span class="comma-num-akn">5. </span><span class="art_text_in_comma">Il conducente non deve ((gareggiare)) in velocit&agrave;. <br></span>
</div>
</div>
<div class="d-flex justify-content-between px-5 my-2">articolo precedente</div>`;

const REG_PAGE = `
<h2 class="article-num-akn" id="art_84">Art. 84</h2>
<span class="art-just-text-akn">
<br>
 (Segnali di pericolo in generale) <br>
 1. I segnali di pericolo hanno forma di triangolo equilatero con un vertice diretto verso l'alto. <br>
 7. In caso di abbinamento con un segnale di <div class="ins-akn">((prescrizione))</div> sullo stesso sostegno. <br>
</span>
<div class="d-flex justify-content-between px-5 my-2"></div>`;

describe('extractNormattivaArticle', () => {
  it('legge un articolo del Codice con commi, rubrica e date', () => {
    const a = extractNormattivaArticle(CDS_PAGE);
    expect(a.number).toBe('Art. 141');
    expect(a.heading).toBe('Velocità');
    expect(a.text).toBe('1. È obbligo del conducente regolare la velocità.\n5. Il conducente non deve gareggiare in velocità.');
    expect(a.vigenteAl).toBe('2026-12-17');
  });

  it('legge un articolo del Regolamento con la rubrica tra parentesi', () => {
    const a = extractNormattivaArticle(REG_PAGE);
    expect(a.heading).toBe('Segnali di pericolo in generale');
    expect(a.text.split('\n')[0]).toMatch(/^1\. I segnali di pericolo hanno forma di triangolo/);
    expect(a.text).toContain('7. In caso di abbinamento con un segnale di prescrizione sullo stesso sostegno.');
  });

  it('rifiuta una pagina senza articolo', () => {
    expect(() => extractNormattivaArticle('<html></html>')).toThrow();
  });
});

describe('citazioni', () => {
  const snapshot = "1. I segnali di pericolo hanno forma di triangolo equilatero con un vertice diretto verso l'alto.";

  it('trova una citazione letterale a meno di spazi, accenti e apostrofi', () => {
    expect(quoteFoundIn('triangolo  equilatero con un vertice diretto verso l’alto', snapshot)).toBe(true);
  });

  it('non trova una citazione parafrasata', () => {
    expect(quoteFoundIn('triangolo con la punta verso l’alto', snapshot)).toBe(false);
  });

  it('rifiuta citazioni troppo corte per significare qualcosa', () => {
    expect(quoteFoundIn('pericolo', snapshot)).toBe(false);
  });

  it('normalizza senza togliere la punteggiatura', () => {
    expect(normalizeForQuote('È  “così”, no?')).toBe('e "cosi", no?');
    expect(sha256('a')).toHaveLength(64);
  });
});

describe('cleanArticleText', () => {
  it('toglie note di aggiornamento e rimandi numerici, non il testo', () => {
    const raw = [
      '7. Chiunque non osserva i limiti minimi di velocità è soggetto alla sanzione.',
      '(19) (29) (43)',
      '8. Somma da € 173 a € 694. (19) (29) ((163))',
      '---------------',
      'AGGIORNAMENTO (19)',
      'Il Decreto 20 dicembre 1996 ha disposto…',
    ].join('\n');
    expect(cleanArticleText(raw)).toBe(
      '7. Chiunque non osserva i limiti minimi di velocità è soggetto alla sanzione.\n8. Somma da € 173 a € 694.',
    );
  });
});

describe('splitLeadingHeading', () => {
  it('legge la rubrica del Regolamento anche su due righe', () => {
    const r = splitLeadingHeading('(Segnali di attraversamento tranviario,\nattraversamento pedonale)\n1. Il segnale…');
    expect(r.heading).toBe('Segnali di attraversamento tranviario, attraversamento pedonale');
    expect(r.text).toBe('1. Il segnale…');
  });

  it('cleanArticleText: il carattere U+008C di Normattiva torna «°»', () => {
    expect(cleanArticleText('strisce oblique a 45\u008c e distanti')).toBe('strisce oblique a 45° e distanti');
  });
});

describe('quoteFoundIn con più pezzi (piano 008)', () => {
  const { quoteFoundIn } = require('@/lib/autoscuole/quiz-theory-text');
  const law = '1. È vietato il sorpasso: a) in prossimità delle intersezioni; b) dei veicoli fermi presso gli attraversamenti pedonali.';
  it('pezzi nell\'ordine del testo', () => {
    expect(quoteFoundIn('È vietato il sorpasso … dei veicoli fermi presso gli attraversamenti pedonali', law)).toBe(true);
    expect(quoteFoundIn('È vietato il sorpasso […] veicoli fermi', law)).toBe(true);
  });
  it('pezzi fuori ordine o inventati', () => {
    expect(quoteFoundIn('dei veicoli fermi presso … È vietato il sorpasso', law)).toBe(false);
    expect(quoteFoundIn('È vietato il sorpasso … dei pedoni distratti', law)).toBe(false);
  });
});
