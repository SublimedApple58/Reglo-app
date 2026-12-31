"use client";

import type { StatoLettura } from "@/lib/portale/coda/stato-lettura";
import type { PagamentiData } from "@/lib/portale/reading/pagamenti-da-letture";

/**
 * REG-882 piano 024 — dati della sezione «Pagamenti» condivisi fra la barra e la pagina: la barra li chiede
 * in anticipo (all'apertura, e di nuovo al passaggio sulla voce) così anche la prima apertura è istantanea;
 * lo skeleton della pagina resta solo come riserva. Una richiesta alla volta, per autoscuola.
 * Nessun import di valori da `lib/portale` (lib/portale/CLAUDE.md).
 */
export type DatiPagamenti = PagamentiData & { stato: StatoLettura };

const URL_DATI = "/api/autoscuole/portale/pagamenti";
/** Dati presi da meno di così non si richiedono al passaggio sulla voce. */
const FRESCHI_MS = 30_000;

let chiave: string | null = null;
let cache: DatiPagamenti | null = null;
let presiAt = 0;
let inVolo: Promise<DatiPagamenti> | null = null;

const allinea = (company: string) => {
  if (chiave === company) return;
  chiave = company;
  cache = null;
  presiAt = 0;
  inVolo = null;
};

/** I dati già presi per questa autoscuola (o `null`). */
export function datiPagamenti(company: string | null | undefined): DatiPagamenti | null {
  return company && chiave === company ? cache : null;
}

/** Chiede i dati (una richiesta alla volta). `forza` = anche se freschi (la pagina all'apertura). */
export function caricaPagamenti(company: string, forza = false): Promise<DatiPagamenti> {
  allinea(company);
  if (inVolo) return inVolo;
  if (!forza && cache && Date.now() - presiAt < FRESCHI_MS) return Promise.resolve(cache);
  const p = fetch(URL_DATI, { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
    .then((j: { data: DatiPagamenti }) => {
      if (chiave === company) {
        cache = j.data;
        presiAt = Date.now();
      }
      return j.data;
    })
    .finally(() => {
      if (inVolo === p) inVolo = null;
    });
  inVolo = p;
  return p;
}

/** Per la barra: in anticipo, senza errori a vista. */
export function precaricaPagamenti(company: string | null | undefined) {
  if (company) void caricaPagamenti(company).catch(() => {});
}
