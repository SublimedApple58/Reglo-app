"use client";

import { useMemo, useState } from "react";
import type { TheoryBlock, TheoryTopicResponse } from "@/components/sala-quiz/api";
import { AulaTopic, simulatedMine } from "./Topic";

/**
 * Solo anteprime (piano 006, fase 2; si toglie in fase 6): la «tua versione» e
 * l'aggiornamento di Reglo sono simulati in memoria, niente scrive sul server.
 */
export function PreviewTopic({
  school,
  data,
  isOwner,
  vista,
}: {
  school: string;
  data: TheoryTopicResponse;
  isOwner: boolean;
  vista?: string;
}) {
  const original = data.topic.blocks;
  const simulated = useMemo(() => simulatedMine(original), [original]);
  const startsCustom = vista === "modificata" || vista === "aggiornata" || vista === "confronta" || vista === "ripristina";
  const [mine, setMine] = useState<TheoryBlock[] | null>(startsCustom ? simulated : null);
  const [baseChanged, setBaseChanged] = useState(vista === "aggiornata" || vista === "confronta");
  const later = (fn: () => void) =>
    new Promise<null>((resolve) =>
      setTimeout(() => {
        fn();
        resolve(null);
      }, 700),
    );

  return (
    <AulaTopic
      school={school}
      data={{ ...data, topic: { ...data.topic, blocks: mine ?? original } }}
      lesson={{ mine: Boolean(mine), baseChanged, original: mine ? original : null }}
      actions={{
        save: (blocks) => later(() => setMine(blocks)),
        restore: () =>
          later(() => {
            setMine(null);
            setBaseChanged(false);
          }),
        keep: () => later(() => setBaseChanged(false)),
      }}
      isOwner={isOwner}
      vista={vista}
      initialDraft={vista === "modifica-cambiata" || vista === "esci" ? simulated : undefined}
    />
  );
}
