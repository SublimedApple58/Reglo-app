"use client";

import dynamic from "next/dynamic";

import { SkBlock } from "@/components/ui/skeleton-v2";
import { useRoadGuard } from "./AutoscuoleRoadPage";
import type { ExamRouteEditorSource } from "./RoadExamRouteEditor";

// La mappa (MapLibre) vive solo nel browser.
const RoadExamRouteEditor = dynamic(
  () => import("./RoadExamRouteEditor").then((m) => ({ default: m.RoadExamRouteEditor })),
  { ssr: false, loading: () => <SkBlock className="h-[calc(100vh-230px)] min-h-[560px] w-full lg:mx-10 lg:w-[calc(100%-80px)]" /> },
);

const num = (v: string | null) => (v != null && v !== "" && Number.isFinite(Number(v)) ? Number(v) : null);

export function RoadExamRouteEditorPage(props: {
  id: string;
  session: string | null;
  fromMs: string | null;
  toMs: string | null;
}) {
  const enabled = useRoadGuard();
  if (!enabled) return <div className="h-40 w-full" />;
  const source: ExamRouteEditorSource =
    props.id !== "nuovo"
      ? { kind: "edit", id: props.id }
      : props.session
        ? { kind: "session", sessionId: props.session, fromMs: num(props.fromMs), toMs: num(props.toMs) }
        : { kind: "new" };
  return <RoadExamRouteEditor source={source} />;
}
