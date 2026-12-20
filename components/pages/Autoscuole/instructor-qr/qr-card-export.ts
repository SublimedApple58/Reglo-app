// REG-451 — esportazione della card QR (estratta dal vecchio dialog): Scarica PNG
// (A4 794×1123 @2x con linee di taglio) e Stampa (A4, stessa pagina). Entrambe
// clonano il nodo `qr-card-sheet` dell'anteprima e ne tolgono la scala.

export const SHEET_W = 794;
export const SHEET_H = 1123;
export const PRINT_SHEET_ID = "__print-sheet";

export const PRINT_CSS = `@media print {
  @page { size: A4; margin: 0; }
  html, body { background: #ffffff !important; }
  body > *:not(#${PRINT_SHEET_ID}) { display: none !important; }
  #${PRINT_SHEET_ID} { display: block !important; }
  /* Chrome stampa senza "Grafica in background" di default: senza questo spariscono
     sfondo navy, foto e riquadro bianco del QR e il testo bianco resta su bianco. */
  #${PRINT_SHEET_ID}, #${PRINT_SHEET_ID} * {
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }
}`;

function makeSheetClone(src: HTMLElement | null): HTMLDivElement | null {
  if (!src) return null;
  const clone = src.cloneNode(true) as HTMLDivElement;
  clone.removeAttribute("data-testid");
  Object.assign(clone.style, {
    transform: "none",
    position: "static",
    width: "210mm",
    height: "297mm",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: "20mm",
    boxShadow: "none",
    borderRadius: "0",
    background: "#ffffff",
  });
  clone.querySelectorAll<HTMLElement>("[data-print-only]").forEach((n) => {
    n.style.display = "flex";
  });
  const inner = clone.querySelector<HTMLElement>("[data-print-only]")?.parentElement;
  if (inner) inner.style.padding = "26px";
  return clone;
}

/** Foglio A4 nascosto + window.print; il foglio sparisce dopo la stampa. */
export function printQrSheet(src: HTMLElement | null) {
  const clone = makeSheetClone(src);
  if (!clone) return;
  document.getElementById(PRINT_SHEET_ID)?.remove();
  const wrap = document.createElement("div");
  wrap.id = PRINT_SHEET_ID;
  wrap.style.cssText = "display:none;width:210mm;height:297mm;overflow:hidden;";
  wrap.appendChild(clone);
  document.body.appendChild(wrap);
  const done = () => {
    wrap.remove();
    window.removeEventListener("afterprint", done);
  };
  window.addEventListener("afterprint", done);
  setTimeout(() => window.print(), 50);
}

/** PNG A4 @2x scaricato come «Reglo - QR <istruttore>.png». Lancia se html-to-image fallisce. */
export async function downloadQrSheetPng(src: HTMLElement | null, instructorName: string) {
  const clone = makeSheetClone(src);
  if (!clone) return;
  clone.style.width = `${SHEET_W}px`;
  clone.style.height = `${SHEET_H}px`;
  const host = document.createElement("div");
  host.style.cssText = `position:fixed;left:-20000px;top:0;width:${SHEET_W}px;height:${SHEET_H}px;overflow:hidden;background:#fff;`;
  host.appendChild(clone);
  document.body.appendChild(host);
  try {
    const { toPng } = await import("html-to-image");
    await new Promise((r) => setTimeout(r, 120));
    const url = await toPng(clone, {
      pixelRatio: 2,
      cacheBust: true,
      width: SHEET_W,
      height: SHEET_H,
      backgroundColor: "#ffffff",
    });
    const a = document.createElement("a");
    a.href = url;
    a.download = `Reglo - QR ${instructorName}.png`;
    a.click();
  } finally {
    host.remove();
  }
}
