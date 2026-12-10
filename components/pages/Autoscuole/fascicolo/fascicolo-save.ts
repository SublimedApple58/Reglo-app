import { reviewGuardianSignature, verifyStudentPhoto } from "@/lib/actions/autoscuole-fascicolo.actions";
import type { FascicoloEntry } from "@/lib/autoscuole/fascicolo/staff-view";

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
};
const DOCUMENT_KEYS: Record<string, string> = { number: "number", expiresAt: "expiresAt" };
const MEDICAL_KEYS: Record<string, string> = { protocol: "protocol", visitAt: "visitAt" };

async function send(method: "PUT" | "PATCH" | "DELETE", url: string, body?: Record<string, unknown>) {
  const response = await fetch(url, {
    method,
    ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
  });
  if (response.ok) return;
  const payload = (await response.json().catch(() => null)) as { error?: string } | null;
  throw new Error(payload?.error ?? "Non siamo riusciti a salvare. Riprova.");
}

/**
 * @param changes solo i campi cambiati: chiave del campo → valore nuovo
 *   (testo, data `YYYY-MM-DD`, codice catastale; `null` = svuotato).
 */
export async function saveFascicoloEntry(
  studentId: string,
  entry: FascicoloEntry,
  changes: Record<string, string | null>,
): Promise<void> {
  const action = entry.action;
  if (!action) return;
  const base = `/api/students/${studentId}`;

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

  if (action.kind === "document") {
    if (action.withPersonalData) {
      await send("PATCH", `${base}/personal-data`, { ...personal, confirm: true });
    } else if (Object.keys(personal).length) {
      await send("PATCH", `${base}/personal-data`, personal);
    }
    await send("PUT", `${base}/documents/${encodeURIComponent(action.requirement)}`, { ...document, confirm: true });
    return;
  }

  if (action.kind === "medical") {
    if (Object.keys(medical).length) {
      await send("PUT", `${base}/medical-certificate`, { caseId: action.caseId, ...medical });
    }
    if (action.receipt) await send("PUT", `${base}/documents/medical_receipt`, { confirm: true });
    await send("PUT", `${base}/medical-history`, { caseId: action.caseId, verified: true });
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
