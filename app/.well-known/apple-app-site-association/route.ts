import { appleAppSiteAssociation } from "@/lib/app-links/config";

// Piano 010 B2: file di associazione dell'app, statico. Niente middleware davanti
// (il matcher esclude i percorsi col punto), niente rimandi, JSON puro.
export const dynamic = "force-static";

export function GET() {
  return new Response(JSON.stringify(appleAppSiteAssociation()), {
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
