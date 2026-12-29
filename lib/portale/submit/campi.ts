import type { PortalePreview } from "@/lib/portale/preview";

/** Campi che vanno sul modulo del Portale: valorizzati, senza i «Controlli di Reglo». */
export function campiDelModulo(preview: Pick<PortalePreview, "groups">) {
  const out: { name: string; label: string; value: string }[] = [];
  const seen = new Set<string>();
  for (const g of preview.groups) {
    if (g.key === "checks") continue;
    for (const f of g.fields) {
      if (!f.value || f.state === "missing" || f.state === "invalid") continue;
      const name = seen.has(f.key) ? `${g.key}.${f.key}` : f.key;
      seen.add(f.key);
      out.push({ name, label: f.label, value: f.value });
    }
  }
  return out;
}

/** Codice fiscale della pratica (per la verifica «Cerca sul Portale»). */
export const codiceFiscaleDi = (preview: Pick<PortalePreview, "groups">) => preview.groups.flatMap((g) => g.fields).find((f) => f.key === "taxCode")?.value ?? "";
