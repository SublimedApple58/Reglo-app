"use server";

import { prisma } from "@/db/prisma";
import { requireGlobalAdmin } from "@/lib/auth-guard";
import { getBackofficeIdentity } from "@/lib/backoffice-auth";
import { STATI_ATTIVI } from "@/lib/portale/coda/famiglie";
import { pausaAMano, prismaInterruttore, riapriAMano, vistaInterruttore } from "@/lib/portale/coda/interruttore";
import type { Operazione } from "@/lib/portale/coda/repo";
import { cosaE, motivoLeggibile, quando, rigaDiStato } from "@/lib/portale/coda/vista";
import { formatError } from "@/lib/utils";

/**
 * REG-882 (piano 018 §5, fase 5) — cruscotto della coda del Portale e interruttore a mano, solo nel
 * backoffice interno. Lo stato dell'interruttore sta nel DB: il worker lo rilegge a ogni giro, quindi
 * non serve raggiungerlo. Niente nomi di allievi qui: autoscuola, cosa, stato.
 */

export type CodaBackoffice = {
  interruttore: ReturnType<typeof vistaInterruttore> & { finoAOra: string | null; aMano: string | null };
  autoscuole: { companyId: string; nome: string; operazioni: { id: string; cosa: string; stato: string; riga: string | null; prossimo: string | null }[] }[];
  totali: { inCoda: number; daVerificare: number; ferme24h: number };
};

const store = () => prismaInterruttore(prisma as never);

export async function getPortaleCodaBackoffice(): Promise<{ success: true; data: CodaBackoffice } | { success: false; message: string }> {
  try {
    await requireGlobalAdmin();
    const now = new Date();
    const [s, attive, ferme] = await Promise.all([
      store().leggi(),
      prisma.portaleOperazione.findMany({ where: { stato: { in: [...STATI_ATTIVI, "da-sistemare"] } }, orderBy: [{ urgente: "desc" }, { createdAt: "asc" }], take: 300 }),
      prisma.portaleOperazione.count({ where: { stato: "ferma", updatedAt: { gte: new Date(now.getTime() - 24 * 3_600_000) } } }),
    ]);
    const ids = [...new Set(attive.map((o) => o.companyId))];
    const aziende = ids.length ? await prisma.company.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : [];
    const nomi = new Map(aziende.map((a) => [a.id, a.name]));
    const sw = { stato: s.stato, finoA: s.finoA };
    const perAzienda = new Map<string, CodaBackoffice["autoscuole"][number]>();
    for (const o of attive) {
      const g = perAzienda.get(o.companyId) ?? { companyId: o.companyId, nome: nomi.get(o.companyId) ?? "Autoscuola", operazioni: [] };
      const r = rigaDiStato(o as unknown as Operazione, sw, now);
      g.operazioni.push({
        id: o.id,
        cosa: cosaE(o.tipo),
        stato: o.stato,
        riga: r.tipo === "calma" || r.tipo === "azione" ? r.testo : null,
        prossimo: o.prossimoTentativo && o.prossimoTentativo > now ? quando(o.prossimoTentativo, now) : null,
      });
      perAzienda.set(o.companyId, g);
    }
    return {
      success: true,
      data: {
        interruttore: { ...vistaInterruttore(s), finoAOra: s.finoA ? quando(s.finoA, now) : null, aMano: s.manuale ? (s.daQuando ? quando(s.daQuando, now) : "") : null },
        autoscuole: [...perAzienda.values()],
        totali: {
          inCoda: attive.filter((o) => o.stato === "in-coda" || o.stato === "in-corso").length,
          daVerificare: attive.filter((o) => o.stato === "da-verificare").length,
          ferme24h: ferme,
        },
      },
    };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

export async function setPortaleInterruttore(azione: "pausa" | "riapri", motivo?: string): Promise<{ success: boolean; message?: string }> {
  try {
    await requireGlobalAdmin();
    const id = await getBackofficeIdentity();
    const chi = id?.kind === "personal" ? id.adminId.slice(0, 64) : "backoffice";
    const now = new Date();
    const ok = azione === "pausa" ? await pausaAMano(store(), { motivo: (motivo ?? "").trim() || "Pausa a mano dal backoffice", chi, now }) : await riapriAMano(store(), { chi, now });
    return ok ? { success: true } : { success: false, message: "L'interruttore è cambiato nel frattempo: ricarica." };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

/**
 * REG-882 piano 020 fase 5 — escalation del bot consegnate a noi (agente v1, senza AI). Le aperte dalla più
 * vecchia, più le ultime 10 chiuse. Tutto già mascherato dal bot; qui niente nomi di allievi.
 */
export type EscalationBackoffice = {
  id: string;
  autoscuola: string;
  cosa: string;
  esito: string;
  motivo: string;
  percorso: string | null;
  titolo: string | null;
  testo: string | null;
  passi: string[];
  quando: string;
  stato: "aperta" | "chiusa";
  nota: string | null;
  chiusa: string | null;
};

export async function getPortaleEscalationBackoffice(): Promise<{ success: true; data: { aperte: EscalationBackoffice[]; chiuse: EscalationBackoffice[] } } | { success: false; message: string }> {
  try {
    await requireGlobalAdmin();
    const now = new Date();
    const sel = { id: true, companyId: true, tipo: true, esito: true, motivo: true, percorso: true, titolo: true, testo: true, passi: true, stato: true, nota: true, chiusaAt: true, createdAt: true } as const;
    const [aperte, chiuse] = await Promise.all([
      prisma.portaleEscalation.findMany({ where: { stato: "aperta" }, orderBy: { createdAt: "asc" }, take: 100, select: sel }),
      prisma.portaleEscalation.findMany({ where: { stato: "chiusa" }, orderBy: { chiusaAt: "desc" }, take: 10, select: sel }),
    ]);
    const ids = [...new Set([...aperte, ...chiuse].map((e) => e.companyId))];
    const aziende = ids.length ? await prisma.company.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : [];
    const nomi = new Map(aziende.map((a) => [a.id, a.name]));
    const vista = (e: (typeof aperte)[number]): EscalationBackoffice => ({
      id: e.id,
      autoscuola: nomi.get(e.companyId) ?? "Autoscuola",
      cosa: cosaE(e.tipo),
      esito: e.esito,
      motivo: motivoLeggibile(e.tipo, e.motivo),
      percorso: e.percorso,
      titolo: e.titolo,
      testo: e.testo,
      passi: Array.isArray(e.passi) ? (e.passi as unknown[]).map(String) : [],
      quando: quando(e.createdAt, now),
      stato: e.stato === "chiusa" ? "chiusa" : "aperta",
      nota: e.nota,
      chiusa: e.chiusaAt ? quando(e.chiusaAt, now) : null,
    });
    return { success: true, data: { aperte: aperte.map(vista), chiuse: chiuse.map(vista) } };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

/** Chiude un'escalation (guardata e sistemata nel codice, o da ignorare), con una nota facoltativa. */
export async function chiudiPortaleEscalation(id: string, nota?: string): Promise<{ success: boolean; message?: string }> {
  try {
    await requireGlobalAdmin();
    if (!/^[0-9a-f-]{36}$/.test(id)) return { success: false, message: "Escalation non trovata." };
    const ident = await getBackofficeIdentity();
    const chi = ident?.kind === "personal" ? ident.adminId.slice(0, 64) : "backoffice";
    const r = await prisma.portaleEscalation.updateMany({
      where: { id, stato: "aperta" },
      data: { stato: "chiusa", chiusaAt: new Date(), chiusaDa: chi, nota: (nota ?? "").trim().slice(0, 500) || null },
    });
    return r.count ? { success: true } : { success: false, message: "Già chiusa o non trovata: ricarica." };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}
