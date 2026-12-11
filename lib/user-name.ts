import { prisma } from "@/db/prisma";
import { syncInstructorName } from "@/lib/sync-instructor-name";

/**
 * REG-966 — nome e cognome in un solo posto.
 *
 * La fonte è `User.firstName` + `User.lastName`; `User.name` (letto da ~120
 * file) è derivato e si riscrive SOLO da qui, insieme alla copia
 * `AutoscuolaInstructor.name`. Così il nome che l'allievo vede nel profilo, la
 * segreteria nel fascicolo e l'istruttore in agenda è lo stesso.
 */

const clean = (value: string | null | undefined) => (value ?? "").replace(/\s+/g, " ").trim();

/** «Nome Cognome»; vuoto se mancano entrambi. */
export function composeUserName(firstName: string | null | undefined, lastName: string | null | undefined): string {
  return [clean(firstName), clean(lastName)].filter(Boolean).join(" ");
}

/**
 * Da un nome scritto tutto insieme (registrazione, vecchie app) ai due campi,
 * solo quando non c'è dubbio: esattamente due parole. Altrimenti `null` e si
 * scrive solo `name` (la segreteria o l'allievo li separeranno dopo).
 */
export function safeNameSplit(full: string | null | undefined): { firstName: string; lastName: string } | null {
  const value = clean(full);
  if (!value || value === "NO_NAME") return null;
  const words = value.split(" ");
  if (words.length !== 2) return null;
  return { firstName: words[0], lastName: words[1] };
}

/** I tre campi da scrivere insieme a partire da nome e cognome. */
export function userNameFields(firstName: string, lastName: string) {
  const first = clean(firstName);
  const last = clean(lastName);
  return { firstName: first || null, lastName: last || null, name: composeUserName(first, last) || "NO_NAME" };
}

/**
 * I campi da scrivere a partire da un nome tutto insieme. Se non si può
 * separare, nome e cognome si azzerano: quelli vecchi non sono più veri e
 * rimetterebbero il nome di prima alla prossima riscrittura.
 */
export function userNameFieldsFromFull(full: string) {
  const split = safeNameSplit(full);
  return split ? userNameFields(split.firstName, split.lastName) : { firstName: null, lastName: null, name: clean(full) };
}

/**
 * Dopo una scrittura di `firstName`/`lastName` (anche parziale): riallinea
 * `name` e la copia dell'istruttore. Solo se ci sono ENTRAMBI: con il solo
 * nome «Mario Rossi» diventerebbe «Mario».
 */
export async function syncDerivedUserName(userId: string): Promise<void> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { firstName: true, lastName: true, name: true } });
  if (!user) return;
  if (!clean(user.firstName) || !clean(user.lastName)) return;
  const name = composeUserName(user.firstName, user.lastName);
  if (name !== user.name) await prisma.user.update({ where: { id: userId }, data: { name } });
  await syncInstructorName(userId, name);
}
