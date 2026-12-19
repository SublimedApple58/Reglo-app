import { notFound } from "next/navigation";
import { SceneStill } from "@/components/aula-v2/Scene";
import s from "@/components/sala-quiz/sala.module.css";

/**
 * Piano 010 — SOLO SVILUPPO: disegna la scena ferma dentro la casella delle
 * miniature della sala quiz, per `scripts/aula/render-scene-covers.cjs`, che
 * la fotografa in WebP per l'app. In produzione non esiste (404).
 */
export default async function CoverRenderPage({ searchParams }: { searchParams: Promise<{ k?: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  const k = (await searchParams).k ?? "";
  return (
    <div className={s.root} style={{ minHeight: 0, padding: 0, background: "#fff" }}>
      <span id="cover" className={s.topicThumb} style={{ width: 256, height: 256, borderRadius: 0 }}>
        <SceneStill sceneKey={k} />
      </span>
    </div>
  );
}
