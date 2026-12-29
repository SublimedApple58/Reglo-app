import type { AppDossier, AppDossierItemKey, AppDossierRedo } from "@/lib/autoscuole/student-checks/app-dossier";

import { DOSSIER_GATE_PENDING } from "./gate-phase";

/**
 * REG-981 — l'allievo e il via (decisioni di Tiziano, 17/12/2026). File puro:
 * niente import del server.
 *
 * - Il via si dà anche a fascicolo incompleto: l'allievo entra e l'app gli
 *   dice cosa gli manca (`outstanding`).
 * - La segreteria può togliere il via: il cancello torna chiuso e l'app
 *   mostra la schermata di blocco, con la nota facoltativa della segreteria,
 *   finché non riceve di nuovo il via (anche questo a fascicolo incompleto).
 */

/**
 * - `waiting_go`: non ha ancora il via (mai avuto);
 * - `inside`: ha il via, usa l'app;
 * - `revoked`: il via gli è stato tolto, l'app lo blocca sul fascicolo.
 */
export type DossierAccessStatus = "waiting_go" | "inside" | "revoked";

/**
 * Lo stato dal cancello già letto (REG-872: per i già iscritti conta la
 * scelta dell'autoscuola). Chiuso = `pending_review`, come lo legge l'app.
 */
export function dossierAccessStatus(member: { dossierGate: string | null; dossierRevokedAt: Date | null }): DossierAccessStatus {
  if (member.dossierGate !== DOSSIER_GATE_PENDING) return "inside";
  return member.dossierRevokedAt ? "revoked" : "waiting_go";
}

export type DossierOutstanding = {
  /** C'è almeno una cosa da fare per l'allievo o da aspettare (todo, redo o waiting). */
  any: boolean;
  /**
   * Voci da completare, non rimandate. `field` = il primo campo da aprire.
   * Piano 012: una voce che la segreteria ha chiesto di caricare ha una riga per
   * richiesta, con `target`, chi, quando, nota e frase; le altre li hanno null.
   * Anche i documenti in più chiesti da caricare (`key` = "other:<chiave>").
   */
  todo: Array<{
    key: AppDossierItemKey | `other:${string}`;
    title: string;
    field: string | null;
    target: string | null;
    requestedAt: string | null;
    requestedBy: string | null;
    note: string | null;
    message: string | null;
  }>;
  /** Voci rimandate dalla segreteria e non ancora rifatte, compresi i documenti in più. */
  redo: Array<AppDossierRedo & { key: AppDossierItemKey | `other:${string}` }>;
  /** Voci che aspettano qualcun altro (oggi solo la firma del genitore). */
  waiting: Array<{ key: AppDossierItemKey; title: string }>;
};

/**
 * Ciò che resta da fare, ricavato dalle voci del fascicolo dell'app. Le voci
 * `review` (caricate, le sta guardando la segreteria) non ci sono: all'allievo
 * non tocca niente. Si calcola a ogni lettura: se completa ciò che mancava,
 * la home non lo dice più.
 */
export function dossierOutstanding(dossier: Pick<AppDossier, "items" | "extraDocuments">): DossierOutstanding {
  type Todo = DossierOutstanding["todo"][number];
  const unasked = { target: null, requestedAt: null, requestedBy: null, note: null, message: null };
  const todo: Todo[] = [
    ...dossier.items
      // Una voce con qualcosa da rifare non è «da fare», salvo ciò che vi è chiesto di caricare (piano 012).
      .filter((item) => item.state === "todo" && (item.redo.length === 0 || (item.requests ?? []).length > 0))
      .flatMap((item): Todo[] =>
        (item.requests ?? []).length
          ? item.requests.map((r) => ({
              key: item.key,
              title: item.title,
              field: r.field,
              target: r.target,
              requestedAt: r.requestedAt,
              requestedBy: r.requestedBy,
              note: r.note,
              message: r.message,
            }))
          : [{ key: item.key, title: item.title, field: item.fields[0] ?? null, ...unasked }],
      ),
    ...dossier.extraDocuments.flatMap((doc): Todo[] =>
      doc.state === "todo" && doc.request
        ? [
            {
              key: doc.requirement as `other:${string}`,
              title: doc.label ?? "Documento",
              field: doc.request.field,
              target: doc.request.target,
              requestedAt: doc.request.requestedAt,
              requestedBy: doc.request.requestedBy,
              note: doc.request.note,
              message: doc.request.message,
            },
          ]
        : [],
    ),
  ];
  const redo: DossierOutstanding["redo"] = [
    ...dossier.items.flatMap((item) => item.redo.map((entry) => ({ ...entry, key: item.key }))),
    ...dossier.extraDocuments.flatMap((doc) =>
      doc.state === "todo" && doc.redo ? [{ ...doc.redo, key: doc.requirement as `other:${string}` }] : [],
    ),
  ];
  const waiting = dossier.items
    .filter((item) => item.state === "waiting")
    .map((item) => ({ key: item.key, title: item.title }));
  return { any: todo.length > 0 || redo.length > 0 || waiting.length > 0, todo, redo, waiting };
}

/**
 * Piano 012 — `scope: "requests"`: per un già iscritto «non disturbarli» l'app
 * riceve solo le voci con una richiesta APERTA (da rifare o da caricare).
 * Le voci rifatte e da confermare non ci sono: per l'allievo sono fatte.
 * `null` = nessuna richiesta aperta (la risposta è `{ enabled: false }`).
 */
export function requestsOnlyDossier<T extends Pick<AppDossier, "items" | "extraDocuments">>(
  dossier: T,
): (T & { done: number; total: number; complete: boolean }) | null {
  const items = dossier.items.filter((item) => item.redo.length > 0 || (item.requests ?? []).length > 0);
  const extraDocuments = dossier.extraDocuments.filter((doc) => doc.state === "todo" && (doc.redo || doc.request));
  if (!items.length && !extraDocuments.length) return null;
  const done = items.filter((item) => item.state === "done").length;
  return { ...dossier, items, extraDocuments, done, total: items.length, complete: false };
}

/** La nota della revoca: facoltativa, una riga per l'allievo. */
export const REVOKE_NOTE_MAX = 300;
