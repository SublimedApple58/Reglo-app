/**
 * REG-882 piano 018 — la coda e il DB (Neon via WebSocket) nel worker.
 * [VERO 29/12 13:13] La lettura dei verbali sul Portale è finita bene, ma la scrittura dell'esito sul DB è
 * fallita: dopo minuti senza query la connessione WebSocket era chiusa e l'errore NON era un `Error`
 * (il log diceva solo «errore»). L'operazione è rimasta «in corso» e il risultato è andato perso.
 *
 * - `descriviErrore`: tipo e messaggio di qualsiasi cosa lanciata (anche un evento o una stringa), mai dati.
 * - `conRiprovaDb`: ogni metodo asincrono del registro della coda, se fallisce per una connessione caduta,
 *   si riprova UNA volta sul DB (una connessione nuova). Mai un nuovo accesso al Portale: questo vale solo
 *   per le query della coda, non per il tentativo.
 */

export function descriviErrore(e: unknown): string {
  if (e instanceof Error) return `${e.name}: ${e.message.split("\n")[0].slice(0, 200)}`;
  if (e === null || e === undefined) return String(e);
  if (typeof e !== "object") return `${typeof e}: ${String(e).slice(0, 200)}`;
  const o = e as { constructor?: { name?: string }; message?: unknown; type?: unknown; error?: unknown };
  const tipo = o.constructor?.name ?? "Object";
  const dentro = o.error instanceof Error ? ` (${o.error.name}: ${o.error.message.split("\n")[0].slice(0, 150)})` : "";
  const msg = typeof o.message === "string" ? o.message : typeof o.type === "string" ? o.type : "";
  return `${tipo}${msg ? `: ${msg.slice(0, 200)}` : ""}${dentro}`;
}

/** Errore da connessione caduta (WebSocket chiuso, socket terminato): si riprova una volta. */
export function connessioneCaduta(e: unknown): boolean {
  if (!(e instanceof Error)) return true; // ErrorEvent del WebSocket e simili: non sono errori della query
  return /connection (terminated|closed|ended)|socket|websocket|ECONNRESET|EPIPE|closed the connection|Client has encountered a connection error|Connection terminated/i.test(
    `${e.name} ${e.message}`,
  );
}

export function conRiprovaDb<T extends object>(obj: T, log: (l: string) => void = () => undefined, attesaMs = 500): T {
  return new Proxy(obj, {
    get(target, prop, recv) {
      const v = Reflect.get(target, prop, recv);
      if (typeof v !== "function") return v;
      return async (...args: unknown[]) => {
        try {
          return await v.apply(target, args);
        } catch (e) {
          if (!connessioneCaduta(e)) throw e;
          log(`DB: ${String(prop)} non riuscita (${descriviErrore(e)}), un nuovo tentativo sul DB`);
          await new Promise((r) => setTimeout(r, attesaMs));
          return v.apply(target, args);
        }
      };
    },
  });
}
