import { reviewGuardianSignature, verifyStudentPhoto } from "@/lib/actions/autoscuole-fascicolo.actions";
import type { FascicoloEntry } from "@/lib/autoscuole/fascicolo/staff-view";

import { prepareImage, type FascicoloFiles } from "./fascicolo-upload";

/**
 * REG-865 — cosa scrive «Conferma» nella finestra del documento. Le scritture
 * passano dalle route del fascicolo che esistono già (stessi controlli
 * dell'app: codice fiscale, comune, protocollo…), nell'ordine dati → conferma,
 * così una conferma non resta mai su dati che il server ha rifiutato.
 */

/** Campo → nome nel PATCH dell'anagrafica. */
const PERSONAL_KEYS: Record<string, string> = {
  birthPlace: "birthMunicipalityCode",
  birthDate: "birthDate",
  taxCode: "taxCode",
  firstName: "firstName",
  lastName: "lastName",
  // REG-965: anagrafica e residenza compilate dalla segreteria.
  sex: "sex",
  citizenship: "citizenship",
  residenceMunicipality: "residenceMunicipalityCode",
  residencePostalCode: "residencePostalCode",
  residenceStreetType: "residenceStreetType",
  residenceStreet: "residenceStreet",
  residenceNumber: "residenceNumber",
};
const DOCUMENT_KEYS: Record<string, string> = { number: "number", expiresAt: "expiresAt" };
const MEDICAL_KEYS: Record<string, string> = { protocol: "protocol", visitAt: "visitAt", doctorType: "doctorType" };

async function send(method: "PUT" | "PATCH" | "DELETE", url: string, body?: Record<string, unknown>) {
  const response = await fetch(url, {
    method,
    ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
  });
  if (response.ok) return;
  const payload = (await response.json().catch(() => null)) as { error?: string } | null;
  throw new Error(payload?.error ?? "Non siamo riusciti a salvare. Riprova.");
}

const UPLOAD_FAILED = "Non siamo riusciti a caricare l'immagine. Riprova.";

/** Manda un'immagine con un form; ritorna la risposta letta. */
async function sendFile(url: string, file: File): Promise<Record<string, unknown>> {
  const form = new FormData();
  form.append("file", await prepareImage(file));
  const response = await fetch(url, { method: "POST", body: form }).catch(() => null);
  const payload = ((await response?.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  if (!response?.ok || payload.success === false) {
    throw new Error((payload.error as string) || (payload.message as string) || UPLOAD_FAILED);
  }
  return payload;
}

/**
 * @param changes solo i campi cambiati: chiave del campo → valore nuovo
 *   (testo, data `YYYY-MM-DD`, codice catastale; `null` = svuotato).
 * @param files le immagini scelte dalla segreteria (REG-965): partono qui,
 *   prima dei dati, così un documento non resta mai scritto senza la sua immagine.
 */
export async function saveFascicoloEntry(
  studentId: string,
  entry: FascicoloEntry,
  changes: Record<string, string | null>,
  files: FascicoloFiles = {},
): Promise<void> {
  const base = `/api/students/${studentId}`;

  // Foto e firma: si scrivono da sole (la foto della segreteria è già guardata).
  if (files.photo) await sendFile(`${base}/media/photo`, files.photo);
  if (files.signature) await sendFile(`${base}/media/signature`, files.signature);
  if (entry.key === "photo" && (files.photo || files.signature)) return;

  // Fronte e retro: prima il file, poi la chiave insieme ai dati del documento.
  const keys: Record<string, string> = {};
  for (const slot of ["front", "back"] as const) {
    const file = files[slot];
    if (!file) continue;
    const { key } = await sendFile(`${base}/documents/uploads/file`, file);
    if (typeof key !== "string") throw new Error(UPLOAD_FAILED);
    keys[`${slot}Key`] = key;
  }

  const action = entry.action;
  if (!action) {
    // Voce senza conferma (es. certificato ancora da scrivere): resta solo la ricevuta.
    if (entry.key === "medical" && keys.frontKey) {
      await send("PUT", `${base}/documents/medical_receipt`, { frontKey: keys.frontKey, confirm: true });
    }
    return;
  }

  const pick = (target: "personal" | "document" | "medical", names: Record<string, string>) => {
    const out: Record<string, string | null> = {};
    for (const field of entry.fields) {
      if (field.target !== target || !(field.key in changes) || !names[field.key]) continue;
      out[names[field.key]] = changes[field.key];
    }
    return out;
  };
  const personal = pick("personal", PERSONAL_KEYS);
  const document = pick("document", DOCUMENT_KEYS);
  const medical = pick("medical", MEDICAL_KEYS);

  if (action.kind === "personal") {
    // Solo i dati cambiati, senza «conferma»: i 🟡 del codice fiscale si
    // confermano dalla tessera, con il documento accanto.
    if (Object.keys(personal).length) await send("PATCH", `${base}/personal-data`, personal);
    return;
  }

  if (action.kind === "document") {
    if (action.withPersonalData) {
      await send("PATCH", `${base}/personal-data`, { ...personal, confirm: true });
    } else if (Object.keys(personal).length) {
      await send("PATCH", `${base}/personal-data`, personal);
    }
    await send("PUT", `${base}/documents/${encodeURIComponent(action.requirement)}`, { ...document, ...keys, confirm: true });
    return;
  }

  if (action.kind === "medical") {
    if (Object.keys(medical).length) {
      await send("PUT", `${base}/medical-certificate`, { caseId: action.caseId, ...medical });
    }
    if (action.receipt || keys.frontKey) {
      await send("PUT", `${base}/documents/medical_receipt`, { ...(keys.frontKey ? { frontKey: keys.frontKey } : {}), confirm: true });
    }
    // L'anamnestico si dà per visto solo quando il certificato c'è (ha il protocollo).
    const protocol = "protocol" in changes ? changes.protocol : entry.fields.find((f) => f.key === "protocol")?.value;
    if (protocol) await send("PUT", `${base}/medical-history`, { caseId: action.caseId, verified: true });
    return;
  }

  const result = action.kind === "photo" ? await verifyStudentPhoto(studentId) : await reviewGuardianSignature(studentId);
  if (!result.success) throw new Error(result.message);
}

/** «Chiedi di rifare»: rimanda la voce all'allievo con i motivi e la nota. */
export const requestFascicoloRedo = (
  studentId: string,
  target: string,
  body: { reasons: string[]; note: string | null },
) => send("PUT", `/api/students/${studentId}/redo/${encodeURIComponent(target)}`, body);

/** La segreteria ci ha ripensato: la voce torna com'era. */
export async function withdrawFascicoloRedo(studentId: string, targets: string[]) {
  for (const target of targets) {
    await send("DELETE", `/api/students/${studentId}/redo/${encodeURIComponent(target)}`);
  }
}

/**
 * Piano gestionale/012 — «Attiva il fascicolo» per un già iscritto «non
 * disturbarli»: tutto, oppure solo alcune voci (una richiesta per voce).
 */
export async function activateFascicolo(
  studentId: string,
  body: { mode: "full" } | { mode: "partial"; targets: string[]; note: string | null },
) {
  const response = await fetch(`/api/students/${studentId}/fascicolo/activation`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (response.ok) return;
  const payload = (await response.json().catch(() => null)) as { error?: string } | null;
  throw new Error(payload?.error ?? "Non siamo riusciti a salvare. Riprova.");
}

/** «Disattiva il fascicolo»: chiude anche le richieste aperte. */
export const deactivateFascicolo = (studentId: string) => send("DELETE", `/api/students/${studentId}/fascicolo/activation`);
