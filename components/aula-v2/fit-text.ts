/**
 * Rifiniture Aula — titoli e schede che vanno a capo su poche parole.
 *
 * Una parola lunga in una colonna stretta può spezzare una frase breve in tre
 * righe da una o due parole («Frenata / d'emergenza con / l'ABS»). Qui ogni
 * testo misurato che sta su 3 o più righe con meno di 1,6 parole per riga
 * scende di carattere, a passi del 4%, fino a stare su meno righe o fino
 * all'80% della misura di partenza. Si riparte sempre dalla misura del CSS,
 * così a ogni ridimensionamento il calcolo è lo stesso.
 */
const TARGETS = "h1, [data-fit-text]";
const MIN = 0.8;

function lines(el: HTMLElement): number {
  const lh = parseFloat(getComputedStyle(el).lineHeight);
  return lh > 0 ? Math.round(el.getBoundingClientRect().height / lh) : 1;
}

function cramped(el: HTMLElement): boolean {
  const words = (el.textContent ?? "").trim().split(/\s+/).filter(Boolean).length;
  const n = lines(el);
  return n >= 3 && words / n < 1.6;
}

/**
 * Pannello dei passi delle scene: se il testo intero (tutti i passi, anche
 * quelli non ancora entrati, e il posto di «Riguarda») non ci sta, i passi si
 * stringono di un grado, al massimo due (`data-fit`, stili in aula.module.css).
 */
function overflows(el: HTMLElement): boolean {
  // Posizioni di impaginazione (il pannello è `position: relative`): le animazioni d'entrata spostano i
  // figli con `transform`, che allunga `scrollHeight` ma non `offsetTop`.
  const last = el.lastElementChild as HTMLElement | null;
  return !!last && last.offsetTop + last.offsetHeight > el.clientHeight + 1;
}
function fitPanel(el: HTMLElement): void {
  let f = 0;
  el.dataset.fit = "0";
  while (f < 2 && overflows(el)) el.dataset.fit = String(++f);
}

/** Prima i titoli (cambiano l'altezza), poi i pannelli dei passi. */
export function fitShortLines(root: HTMLElement | null): void {
  if (!root) return;
  for (const el of root.querySelectorAll<HTMLElement>(TARGETS)) {
    el.style.fontSize = "";
    if (!cramped(el)) continue;
    const base = parseFloat(getComputedStyle(el).fontSize);
    for (let k = 0.96; k >= MIN - 1e-6; k -= 0.04) {
      el.style.fontSize = `${(base * k).toFixed(2)}px`;
      if (!cramped(el)) break;
    }
  }
  for (const el of root.querySelectorAll<HTMLElement>("[data-fit-panel]")) fitPanel(el);
}
