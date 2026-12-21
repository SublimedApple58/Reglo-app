/**
 * REG-983 — Informativa e autorizzazione per l'accesso di Reglo al Portale
 * dell'Automobilista con le credenziali dell'autoscuola.
 *
 * Fonte unica del testo: la schermata lo mostra da qui e ogni consenso salva
 * `PORTALE_CONSENT_VERSION`. Se cambia una parola del testo, cambia la versione
 * (e il consenso va richiesto di nuovo). Copia per il legale:
 * `~/Developer/reglo/plans/gestionale/012-informativa-portale.md` (stesso testo).
 */

export const PORTALE_CONSENT_VERSION = "2026-12-21.1";

export type ConsentSection = { title: string; paragraphs: string[]; bullets?: string[] };

export const PORTALE_CONSENT_TITLE = "Informativa e autorizzazione per il Portale dell'Automobilista";

export const PORTALE_CONSENT_INTRO =
  "Per mostrarti in Reglo avvisi, pratiche, foglio rosa ed esami, Reglo entra nel Portale dell'Automobilista con le credenziali della tua autoscuola. Lo fa solo dopo la tua autorizzazione e solo per leggere.";

/** I quattro punti che si vedono subito, prima del testo completo. */
export const PORTALE_CONSENT_SUMMARY: { title: string; text: string }[] = [
  { title: "Solo lettura", text: "Reglo legge. Non invia pratiche, non prenota, non paga, non cambia dati." },
  { title: "Cosa legge", text: "Avvisi degli uffici e, con il PIN, pratiche, foglio rosa ed esami degli allievi." },
  { title: "Credenziali cifrate", text: "Nessuno le vede in chiaro. I dati restano su server nell'Unione europea." },
  { title: "Revoca quando vuoi", text: "Cancelliamo subito credenziali e dati letti dal Portale." },
];

export const PORTALE_CONSENT_SECTIONS: ConsentSection[] = [
  {
    title: "1. Chi tratta i dati",
    paragraphs: [
      "Reglo S.R.L., P.IVA e C.F. 18736761000, sede legale in Via della Bufalotta 5, Roma. Contatto per la privacy: tiziano.difelice@reglo.it.",
      "Per le credenziali del Portale e per la registrazione di questa autorizzazione, Reglo è titolare del trattamento.",
      "Per i dati degli allievi letti dal Portale il titolare resta la tua autoscuola: Reglo li tratta per tuo conto, come responsabile del trattamento (art. 28 GDPR), secondo il contratto di servizio.",
    ],
  },
  {
    title: "2. Cosa fa Reglo",
    paragraphs: [
      "Entra nel Portale con il nome utente, la password e, se lo inserisci, il PIN della tua utenza, e legge le pagine che ti riguardano.",
      "Non invia pratiche, non prenota esami, non fa pagamenti, non modifica dati, password o PIN. Ogni accesso viene registrato con data, ora ed esito.",
    ],
  },
  {
    title: "3. Quali dati legge",
    paragraphs: [],
    bullets: [
      "Dati dell'utenza: nome utente, intestazione e uffici della Motorizzazione di riferimento.",
      "Avvisi pubblicati dagli uffici per le autoscuole.",
      "Con il PIN: pratiche patente degli allievi e il loro stato, foglio rosa e scadenze, prove d'esame prenotate ed esiti. Possono comprendere nome, cognome, codice fiscale, data di nascita e numero di pratica degli allievi.",
      "Reglo non conserva copie di documenti né dati sulla salute eventualmente presenti nelle pratiche.",
    ],
  },
  {
    title: "4. Perché e su quale base",
    paragraphs: [
      "Finalità: mostrarti in Reglo lo stato delle pratiche, così non devi controllarle a mano sul Portale.",
      "Base giuridica: il contratto di servizio tra la tua autoscuola e Reglo (art. 6, par. 1, lett. b, GDPR) e questa autorizzazione, che puoi revocare in ogni momento. Per i dati degli allievi vale la base giuridica della tua autoscuola per la gestione delle loro pratiche.",
      "Confermando dichiari di essere autorizzato a usare queste credenziali per conto dell'autoscuola.",
    ],
  },
  {
    title: "5. Dove e per quanto",
    paragraphs: [
      "I dati stanno su server nell'Unione europea (Francoforte, Germania), presso fornitori di hosting e database che agiscono come sub-responsabili di Reglo.",
      "Credenziali e dati letti restano finché l'autorizzazione è attiva: a ogni lettura i dati nuovi sostituiscono i precedenti. Alla revoca, o alla fine del contratto, si cancellano subito.",
      "La registrazione di questa autorizzazione (chi l'ha data, quando e con quale testo) si conserva per 10 anni dalla revoca, per poter dimostrare che gli accessi erano autorizzati.",
    ],
  },
  {
    title: "6. Sicurezza",
    paragraphs: [
      "Password e PIN si salvano cifrati (AES-256) con una chiave tenuta separata dal database. Dopo il salvataggio nessuno li vede in chiaro, né in Reglo né tu: si possono solo sostituire. Li usa soltanto il sistema che legge il Portale e non compaiono mai nei log.",
      "Solo il titolare dell'autoscuola può inserire, cambiare o togliere le credenziali.",
    ],
  },
  {
    title: "7. Revoca e diritti",
    paragraphs: [
      "Puoi revocare l'autorizzazione quando vuoi da questa pagina: Reglo cancella subito credenziali e dati letti e smette di accedere al Portale. La revoca non cambia gli accessi già fatti.",
      "Hai diritto di accesso, rettifica, cancellazione, limitazione, opposizione e portabilità dei dati (artt. 15–22 GDPR): scrivi a tiziano.difelice@reglo.it. Puoi anche proporre reclamo al Garante per la protezione dei dati personali (www.garanteprivacy.it).",
      "Gli allievi esercitano i loro diritti verso la tua autoscuola, che Reglo aiuta a rispondere.",
    ],
  },
];

/** Testo completo in Markdown (per il file del legale e per eventuali esportazioni). */
export function portaleConsentMarkdown() {
  const lines = [`# ${PORTALE_CONSENT_TITLE}`, "", `Versione ${PORTALE_CONSENT_VERSION}`, "", PORTALE_CONSENT_INTRO, ""];
  for (const s of PORTALE_CONSENT_SECTIONS) {
    lines.push(`## ${s.title}`, "");
    for (const p of s.paragraphs) lines.push(p, "");
    for (const b of s.bullets ?? []) lines.push(`- ${b}`);
    if (s.bullets?.length) lines.push("");
  }
  lines.push("**Acconsento**: autorizzo Reglo ad accedere al Portale dell'Automobilista con le credenziali della mia autoscuola, solo in lettura, come descritto sopra.", "");
  return lines.join("\n");
}

export const PORTALE_CONSENT_CTA_TEXT =
  "Autorizzo Reglo ad accedere al Portale dell'Automobilista con le credenziali della mia autoscuola, solo in lettura, come descritto sopra.";
