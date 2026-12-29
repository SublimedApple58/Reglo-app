import "server-only";

import { after } from "next/server";
import { sendAutoscuolaPushToUsers } from "@/lib/autoscuole/push";
import { sendLiveActivityPushes, type LiveActivityPush } from "@/lib/push/apns-live-activity";
import { buildTheoryLive, type TheoryLive } from "@/lib/aula/lesson-live";
import {
  getLessonState,
  listActivityTokens,
  readLessonExtras,
  removeActivityTokens,
} from "@/lib/aula/lesson-state";

/**
 * Lezioni v2 — push di aggiornamento della lezione ai collegati (spec 009 §3.6, §3.7, §7). Un solo punto di
 * partenza: ogni cambio di argomento, fine, quiz o stato (`rev` che sale) chiama `notifyLessonChanged`.
 *
 * - **iOS**: aggiornamento della Live Activity via APNs (`lib/push/apns-live-activity.ts`), spento finché non c'è la
 *   chiave. Senza Live Activity (permesso negato, sistema vecchio) niente: l'app aperta legge `theory-live`.
 * - **Android**: push di soli dati via Expo (`kind: theory_live_update` / `theory_live_end`), con cui l'app aggiorna la
 *   notifica fissa. Spenta finché l'app non la sa gestire: `THEORY_LIVE_ANDROID_PUSH=1`.
 * - Su staging partono anche (dal 29/12); le spegne solo `DISABLE_EXTERNAL_SENDS=1` (`pushSendsDisabled`).
 * Gira dopo la risposta (`after`): la console del docente non aspetta mai le push.
 */

export const androidLivePushEnabled = () => process.env.THEORY_LIVE_ANDROID_PUSH === "1";

function runAfterResponse(label: string, fn: () => Promise<unknown>) {
  const run = () => fn().catch((error) => console.error(`[aula-lesson-push] ${label}`, error));
  try {
    after(run);
  } catch {
    void run();
  }
}

/** Il `content-state` della Live Activity: le stesse parole e la stessa ora dell'app. */
export function liveActivityContent(live: TheoryLive, status: "RUNNING" | "ENDED") {
  return {
    title: live.title,
    icon: live.topic?.icon ?? "lavagna",
    chapterNumber: live.topic?.number ?? null,
    endsAt: Math.floor(new Date(live.endsAt).getTime() / 1000),
    quiz: live.quiz && live.quiz.status !== "ENDED" ? { code: live.quiz.code, status: live.quiz.status } : null,
    ended: status === "ENDED",
    rev: live.rev,
  };
}

/** Dati piatti per la push Android (Expo vuole valori semplici). */
export function androidLiveData(live: TheoryLive, status: "RUNNING" | "ENDED") {
  return {
    kind: status === "ENDED" ? "theory_live_end" : "theory_live_update",
    code: live.code,
    blockId: live.blockId,
    rev: live.rev,
    title: live.title,
    icon: live.topic?.icon ?? "lavagna",
    chapterNumber: live.topic?.number ?? null,
    endsAt: live.endsAt,
    quizCode: live.quiz && live.quiz.status !== "ENDED" ? live.quiz.code : null,
    quizStatus: live.quiz?.status ?? null,
  };
}

async function sendLessonUpdate(code: string, alert?: { title: string; body: string }) {
  const state = await getLessonState(code);
  if (!state) return;
  const [live, extras, tokens] = await Promise.all([
    buildTheoryLive(state),
    readLessonExtras(code),
    listActivityTokens(code),
  ]);
  const userIds = extras.present.map((p) => p.userId);
  if (!userIds.length) return;
  const status = state.status;

  const pushes: LiveActivityPush[] = userIds
    .filter((u) => tokens[u])
    .map((u) => ({
      token: tokens[u],
      event: status === "ENDED" ? "end" : "update",
      contentState: liveActivityContent(live, status),
      ...(status === "ENDED" ? { dismissalDate: Math.floor(Date.now() / 1000) + 15 * 60 } : {}),
      ...(alert ? { alert } : {}),
    }));
  const ios = await sendLiveActivityPushes(pushes);
  if (ios.invalidTokens.length) {
    const bad = new Set(ios.invalidTokens);
    await removeActivityTokens(
      code,
      userIds.filter((u) => bad.has(tokens[u])),
    );
  }

  if (androidLivePushEnabled()) {
    await sendAutoscuolaPushToUsers({
      companyId: state.companyId,
      userIds,
      platforms: ["android"],
      silent: true,
      title: "",
      body: "",
      data: androidLiveData(live, status),
    });
  }
}

/** Dopo un cambio di argomento, fine, quiz o stato: aggiorna Live Activity e notifica fissa dei collegati. */
export function notifyLessonChanged(code: string) {
  runAfterResponse("aggiornamento", () => sendLessonUpdate(code));
}

/**
 * Quiz nato nella lezione (§3.7): l'invito vive nella Live Activity («Il quiz sta iniziando», «Partecipa»). Chi non
 * ha la Live Activity attiva — e, finché l'invio APNs è spento, tutti gli iPhone — riceve la push normale, subito e
 * non da Trigger. Su Android l'invito è la notifica fissa quando la sua push è accesa, altrimenti la push normale.
 */
export function inviteConnectedToQuiz(lessonCode: string, quizCode: string) {
  runAfterResponse("invito al quiz", async () => {
    const state = await getLessonState(lessonCode);
    if (!state) return;
    const [extras, tokens, live] = await Promise.all([
      readLessonExtras(lessonCode),
      listActivityTokens(lessonCode),
      buildTheoryLive(state),
    ]);
    const userIds = extras.present.map((p) => p.userId);
    if (!userIds.length) return;
    const alert = { title: "Il quiz sta iniziando", body: live.title };

    const withActivity = userIds.filter((u) => tokens[u]);
    const ios = await sendLiveActivityPushes(
      withActivity.map((u) => ({
        token: tokens[u],
        event: "update" as const,
        contentState: liveActivityContent(live, "RUNNING"),
        alert,
      })),
    );
    // Prova a secco (chiave assente): nessuna Live Activity si aggiorna davvero, quindi push normale per tutti.
    const covered = ios.dryRun ? new Set<string>() : new Set(withActivity);
    const rest = userIds.filter((u) => !covered.has(u));
    if (!rest.length) return;
    const data = { kind: "aula_quiz_started", code: quizCode, lessonCode, blockId: state.blockId };
    if (androidLivePushEnabled()) {
      await sendAutoscuolaPushToUsers({
        companyId: state.companyId,
        userIds: rest,
        platforms: ["android"],
        silent: true,
        title: "",
        body: "",
        data: { ...androidLiveData(live, "RUNNING"), quizCode, quizStatus: "LOBBY" },
      });
      await sendAutoscuolaPushToUsers({
        companyId: state.companyId,
        userIds: rest,
        platforms: ["ios"],
        title: alert.title,
        body: alert.body,
        data,
      });
      return;
    }
    await sendAutoscuolaPushToUsers({ companyId: state.companyId, userIds: rest, title: alert.title, body: alert.body, data });
  });
}
