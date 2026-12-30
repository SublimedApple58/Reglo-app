import type { LessonView } from "@/lib/aula/lesson-state";

function safeDecode(v: string): string {
  try {
    return decodeURIComponent(v);
  } catch {
    return v;
  }
}

/**
 * Dal percorso di Aula alla vista della console, al capitolo aperto e al tema aperto (`/argomenti/3/temi/<slug>`,
 * `/presenta/3?tema=<slug>`), che vanno nel segnale `POST chapter`.
 */
export function viewOf(
  rel: string,
  slide: number | null,
): { view: LessonView; chapterNumber: number | null; themeSlug?: string | null } {
  const [pathOnly, query] = rel.split("?");
  let m = pathOnly.match(/^\/presenta\/(\d+)/);
  if (m) {
    const tema = new URLSearchParams(query ?? "").get("tema");
    return { view: { kind: "present", slide, path: rel }, chapterNumber: Number(m[1]), themeSlug: tema || null };
  }
  m = pathOnly.match(/^\/argomenti\/(\d+)(?:\/temi\/([^/]+))?/);
  if (m) {
    const themeSlug = m[2] ? safeDecode(m[2]) : null;
    return { view: { kind: "chapter", path: rel }, chapterNumber: Number(m[1]), themeSlug };
  }
  m = pathOnly.match(/^\/presentazioni\/([^/]+)\/presenta/);
  if (m) return { view: { kind: "present", presentationId: m[1], slide, path: rel }, chapterNumber: null };
  if (/^\/live\//.test(pathOnly)) return { view: { kind: "quiz", path: rel }, chapterNumber: null };
  if (pathOnly === "/lezione") return { view: { kind: "waiting", path: rel }, chapterNumber: null };
  // La home (e le pagine senza lezione dentro) non si riapre: `path` resta vuoto.
  return { view: { kind: "home", path: pathOnly === "" ? null : rel }, chapterNumber: null };
}
