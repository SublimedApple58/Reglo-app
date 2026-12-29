/**
 * Cosa conta come «guida» in un totale (Tiziano, 24/12/2026, richiesta New Drive):
 * «Tutte» = fatte + in programma. Annullate e assenti stanno fuori, insieme, nel
 * solo filtro «Annullate». Modulo puro: lo usano la scheda allievo, gli ex allievi
 * e la pagina Allievi di prima. Equivalente nell'app: `LessonsOverview.tsx`.
 */
const OFF = new Set(["cancelled", "no_show", "consortium_cancelled", "consortium_rejected"]);

export const countsInTotal = (status: string | null | undefined) => !OFF.has((status ?? "").trim().toLowerCase());
