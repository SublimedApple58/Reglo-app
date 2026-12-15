/**
 * Testi di Passaguida (scambi tra allievi) che escono dal server: push e righe
 * della casella. Parole: l'allievo **cede** e un compagno **prende**, mai
 * «scambio» o «sostituto». Date come le altre righe dell'app:
 * «mer 16 dic · 16:00» (gemello di `formatDay · formatTime` del mobile).
 * Puro, senza Prisma: si prova con i test unitari.
 */

const TIMEZONE = "Europe/Rome";

/** «mer 16 dic» nel fuso dell'autoscuola. */
export const formatSwapDay = (date: Date) =>
  date.toLocaleDateString("it-IT", {
    timeZone: TIMEZONE,
    weekday: "short",
    day: "2-digit",
    month: "short",
  });

/** «16:00» nel fuso dell'autoscuola. */
export const formatSwapTime = (date: Date) =>
  date.toLocaleTimeString("it-IT", {
    timeZone: TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
  });

/** «mer 16 dic · 16:00». */
export const formatSwapWhen = (date: Date) => `${formatSwapDay(date)} · ${formatSwapTime(date)}`;

/** Push `swap_offer` ai compagni che possono prendere la guida. */
export const swapOfferPushText = (requesterName: string, startsAt: Date) => ({
  title: `${requesterName} lascia una guida`,
  body: `${formatSwapWhen(startsAt)}. Apri Passaguida per prenderla.`,
});

/** Push `swap_accepted` a chi ha ceduto la guida. */
export const swapAcceptedPushText = (takerName: string, startsAt: Date) => ({
  title: `${takerName} ha preso la tua guida`,
  body: `${formatSwapWhen(startsAt)}. Ora la guida è sua.`,
});

/** Push `swap_instructor_notify` all'istruttore della guida. */
export const swapInstructorPushText = (takerName: string, giverName: string, startsAt: Date) => ({
  title: `${takerName} ha preso la guida di ${giverName}`,
  body: `${formatSwapWhen(startsAt)}. ${giverName} l'ha ceduta in Passaguida.`,
});

/** Messaggi d'errore che l'app mostra all'allievo. */
export const SWAP_ERRORS = {
  disabled: "Passaguida non è attiva nella tua autoscuola.",
  notOwner: "Questa guida non è tua.",
  invalidStatus: "Questa guida non si può cedere.",
  alreadyOffered: "Questa guida è già in Passaguida.",
  tooLate: "Troppo tardi per cedere la guida: manca meno di un'ora.",
  notFound: "Questa guida non è più disponibile.",
  notTakeable: "Questa guida non si può prendere.",
  wrongLocation: "Questa guida è in un luogo che non è tra i tuoi.",
  blocked: "Le tue prenotazioni sono bloccate: non puoi prendere guide. Contatta la tua autoscuola.",
  otherGroup: "Questa guida è di un allievo di un altro gruppo: non puoi prenderla.",
  wrongVehicle: "Questa guida usa un veicolo non adatto alla tua patente.",
  alreadyTaken: "L'ha già presa un compagno.",
} as const;

/** Limite settimanale superato prendendo la guida. */
export const swapWeeklyLimitText = (usage: string, limit: string) =>
  `Hai già ${usage} in questa settimana: prendendo questa guida supereresti il limite di ${limit} a settimana.`;
