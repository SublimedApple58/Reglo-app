import { RoadHeadquartersGate } from "@/components/pages/Autoscuole/road/RoadHeadquartersGate";
import { RoadShell } from "@/components/pages/Autoscuole/road/RoadShell";

/**
 * Pagine Road: una cornice sola (piano road/012), che resta montata passando da
 * una pagina all'altra. Senza l'indirizzo della sede (REG-656) il titolare
 * viene fermato.
 */
export default function AutoscuoleRoadLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <RoadShell>{children}</RoadShell>
      <RoadHeadquartersGate />
    </>
  );
}
