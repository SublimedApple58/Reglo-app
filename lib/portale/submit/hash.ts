import crypto from "crypto";

import type { PortalePreview } from "@/lib/portale/preview";

/** Impronta dei valori della pratica: se cambia, un rifiuto o un fermo non valgono più. */
export function previewHash(preview: Pick<PortalePreview, "groups">) {
  const values = preview.groups.flatMap((g) => g.fields.map((f) => `${g.key}.${f.key}=${f.value ?? ""}`));
  return crypto.createHash("sha256").update(values.join("\n")).digest("hex");
}
