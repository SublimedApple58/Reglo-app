"use client";

import type { TheoryTopicResponse } from "@/components/sala-quiz/api";
import {
  keepAulaTheoryLesson,
  restoreAulaTheoryLesson,
  saveAulaTheoryLesson,
} from "@/lib/actions/aula-theory.actions";
import { AulaTopic, type TopicLesson } from "./Topic";

const done = (res: { success: boolean; message?: string }) =>
  res.success ? null : (res.message ?? "Non è andata: riprova.");

/** Il tema sulle rotte vere: le scritture vanno al server (solo titolare). */
export function LiveTopic({
  school,
  data,
  lesson,
  isOwner,
}: {
  school: string;
  data: TheoryTopicResponse;
  lesson: TopicLesson;
  isOwner: boolean;
}) {
  const topicId = data.topic.id;
  return (
    <AulaTopic
      school={school}
      data={data}
      lesson={lesson}
      isOwner={isOwner}
      actions={{
        save: async (blocks) => done(await saveAulaTheoryLesson({ topicId, blocks })),
        restore: async () => done(await restoreAulaTheoryLesson({ topicId })),
        keep: async () => done(await keepAulaTheoryLesson({ topicId })),
      }}
    />
  );
}
