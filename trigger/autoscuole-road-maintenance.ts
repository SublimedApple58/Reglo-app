import { schedules } from "@trigger.dev/sdk/v3";
import { getPrisma } from "@/trigger/prisma";
import { runRoadCleanTracks, runRoadMaintenance } from "@/lib/autoscuole/road/maintenance";
import { AUTOSCUOLE_CACHE_SEGMENTS, invalidateAutoscuoleCache } from "@/lib/autoscuole/cache";

/**
 * REG-638 Reglo Road: chiude le sessioni GPS dimenticate aperte e cancella
 * percorsi e segnalazioni oltre i 12 mesi.
 * REG-836: guide singole e di gruppo si chiudono da sole alla scadenza (fine
 * prevista + 15 min, vedi `lib/autoscuole/road/auto-end.ts`) e diventano
 * completate, con l'agenda da rinfrescare; gli esami restano a fine + 30 min.
 * REG-713: calcola e salva la traccia pulita (con Google Roads) delle guide
 * finite che non ce l'hanno ancora agganciata, una volta sola: il dettaglio
 * della guida in lettura non la calcola più.
 */
export const autoscuoleRoadMaintenance = schedules.task({
  id: "autoscuole-road-maintenance",
  cron: "*/15 * * * *",
  run: async () => {
    const prisma = await getPrisma();
    const { companies, ...result } = await runRoadMaintenance(prisma);
    for (const companyId of companies) {
      await invalidateAutoscuoleCache({ companyId, segments: [AUTOSCUOLE_CACHE_SEGMENTS.AGENDA] }).catch((e) =>
        console.warn("[road] agenda non rinfrescata", e),
      );
    }
    const tracks = await runRoadCleanTracks(prisma);
    return { ok: true, ...result, ...tracks };
  },
});
