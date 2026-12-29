/**
 * Chi incassa una cancellazione tardiva (piano ui/009, 25/12/2026). Con i pagamenti
 * automatici la penale la preleva da sola il job (`processAutoscuolaPenaltyCharges`)
 * per ogni guida nata con la carta: segnarla anche «da pagare» la farebbe pagare due volte.
 *
 * - `credit`: coperta da un credito guida;
 * - `card`: la penale si preleva dalla carta, non ancora fatto;
 * - `card_paid`: prelievo fatto o in corso, da qui non si annulla;
 * - `manual`: la incassa l'autoscuola, «Segna da pagare» la mette fra le guide da pagare.
 */
export type LatePayment = "credit" | "card" | "card_paid" | "manual";

export function latePaymentOf(a: {
  creditApplied: boolean;
  paymentRequired: boolean;
  /** Valorizzato = si incassa a mano (es. posti nelle guide di gruppo). */
  manualPaymentStatus: string | null;
  /** Un prelievo riuscito o in corso. */
  cardTaken: boolean;
}): LatePayment {
  if (a.creditApplied) return "credit";
  if (!a.paymentRequired || a.manualPaymentStatus !== null) return "manual";
  return a.cardTaken ? "card_paid" : "card";
}

/** Cosa succede davvero ai soldi, e come si chiamano le due scelte. */
export const LATE_PAY: Record<LatePayment, { text: string; yes: string; no?: string }> = {
  credit: { text: "Coperta da un credito guida: puoi trattenerlo o restituirlo", yes: "Trattieni", no: "Restituisci" },
  card: { text: "La penale si preleva dalla sua carta", yes: "Fai pagare", no: "Non far pagare" },
  card_paid: { text: "Penale già prelevata dalla sua carta", yes: "Ho visto" },
  manual: { text: "Se la segni, resta da pagare nella sua scheda. Nessun prelievo", yes: "Segna da pagare", no: "Non far pagare" },
};
