import { z } from "zod";

/**
 * Validazione dei `limits` AUTOSCUOLE salvati dal backoffice
 * («Salva modifiche» nel dettaglio autoscuola).
 *
 * Il form rimanda TUTTI i limits dell'autoscuola, anche quelli che non tocca e
 * che nascono altrove (impostazioni dell'autoscuola, Road, voce...). Per questo:
 * - qualsiasi chiave accetta un valore JSON qualsiasi (anche array di oggetti,
 *   es. `roadCustomMarkers`): prima uno schema che ammetteva solo array di
 *   stringhe/numeri faceva fallire l'intero salvataggio con «Invalid input»
 *   appena l'autoscuola aveva una segnalazione Road personalizzata;
 * - le chiavi che il backoffice governa (moduli accesi/spenti) restano tipizzate
 *   in modo stretto.
 */

type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

const jsonValueSchema: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.null(),
    z.array(jsonValueSchema),
    z.record(z.string(), jsonValueSchema),
  ]),
);

export const backofficeCompanyLimitsSchema = z
  .object({
    gestionaleEnabled: z.boolean().optional(),
    // REG-872: allievi già iscritti all'accensione (si cambia solo da qui).
    gestionaleExistingStudents: z.enum(["skip", "dossier"]).optional(),
    roadEnabled: z.boolean().optional(),
    // Scritte dalle impostazioni dell'autoscuola: il backoffice le rimanda
    // invariate, ma la forma resta quella attesa da Road.
    roadCustomMarkers: z
      .array(z.object({ id: z.string(), label: z.string() }).catchall(jsonValueSchema))
      .optional(),
  })
  .catchall(jsonValueSchema);

export type BackofficeCompanyLimits = z.infer<typeof backofficeCompanyLimitsSchema>;
