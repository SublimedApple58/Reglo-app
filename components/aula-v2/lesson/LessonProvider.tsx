"use client";

import { createContext, startTransition, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  LessonApiError,
  lessonApi,
  type AgendaLessonProposal,
  type AulaLessonHome,
  type LessonSnapshot,
  type LessonSummary,
  type LessonView,
} from "./api";
import { LessonResumedToast, OtherTabScreen } from "./LessonScreens";
import { TerminateSheet } from "./TerminateSheet";
import l from "./lesson.module.css";

/**
 * Lezioni v2 — la lezione vista dalla console di Aula (piano aula/002, Fase 4). Vive nel layout di Aula, quindi resta
 * montata fra le pagine: battito, vista, capitolo aperto e secondi per capitolo partono da qui. Tutto lo stato vero
 * sta sul server (`lesson/current`); qui c'è l'ultima copia nota, così niente aspetta la rete per disegnarsi.
 */

type LessonCtx = {
  enabled: boolean;
  lesson: LessonSnapshot | null;
  agenda: AgendaLessonProposal | null;
  /**
   * false = la lezione e l'agenda arrivate col layout sono vecchie (pagina servita dalla cache del router, es. il
   * prefetch del menu fatto prima di spostare la lezione) e la rilettura è in corso: la card mostra lo skeleton invece
   * di un «Nessuna lezione» che potrebbe non essere vero.
   */
  agendaReady: boolean;
  /** Scarto fra l'orologio del server e quello del PC (ms): i tempi si contano dal server. */
  offset: number;
  online: boolean;
  /** Dove torna «Torna alla lezione» dalla sala d'attesa aperta con «Mostra QR». */
  returnTo: string | null;
  setReturnTo: (path: string | null) => void;
  /** Dopo un avvio: la lezione nuova, già letta dal server. */
  adopt: (lesson: LessonSnapshot) => void;
  refresh: () => Promise<void>;
  end: () => Promise<void>;
  /** «Termina lezione»: chiude (anche il quiz aperto) e porta a «Lezione finita». */
  terminate: () => Promise<void>;
  /** Riepilogo dell'ultima lezione chiusa da qui, per «Lezione finita» senza attese. */
  finished: LessonSummary | null;
  /** Cambio della fine dal countdown (`PATCH ends-at`). */
  setEndsAt: (endsAt: string) => Promise<void>;
  /** Riga d'avviso del conflitto («Alle 19:30 hai una guida»), dall'ultimo battito. */
  warning: { kind: string; startsAt: string } | null;
  /** Apre «Terminare la lezione?»; `confirming` = foglio aperto (la presentazione non usa Esc). */
  askTerminate: () => void;
  confirming: boolean;
  tabId: string;
};

const Ctx = createContext<LessonCtx | null>(null);

export const useLesson = () => {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useLesson fuori da LessonProvider");
  return ctx;
};

/** Come `useLesson`, ma senza provider (pagine fuori da Aula) restituisce null. */
export const useLessonMaybe = () => useContext(Ctx);

const TAB_KEY = "aula:lesson:tab";
const BEAT_FG_MS = 20_000;
const BEAT_BG_MS = 60_000;
const HOME_POLL_MS = 30_000;
const WAITING_POLL_MS = 3_000;
/** Oltre quest'età i dati del layout non vengono dal server adesso ma da una cache del router. */
const STALE_INITIAL_MS = 4_000;

function readTabId(): string {
  try {
    const saved = sessionStorage.getItem(TAB_KEY);
    if (saved) return saved;
    const id = `tab-${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
    sessionStorage.setItem(TAB_KEY, id);
    return id;
  } catch {
    return `tab-${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
  }
}

/** Dal percorso di Aula alla vista della console. */
function viewOf(rel: string, slide: number | null): { view: LessonView; chapterNumber: number | null } {
  const [pathOnly] = rel.split("?");
  let m = pathOnly.match(/^\/presenta\/(\d+)/);
  if (m) return { view: { kind: "present", slide, path: rel }, chapterNumber: Number(m[1]) };
  m = pathOnly.match(/^\/argomenti\/(\d+)/);
  if (m) return { view: { kind: "chapter", path: rel }, chapterNumber: Number(m[1]) };
  m = pathOnly.match(/^\/presentazioni\/([^/]+)\/presenta/);
  if (m) return { view: { kind: "present", presentationId: m[1], slide, path: rel }, chapterNumber: null };
  if (/^\/live\//.test(pathOnly)) return { view: { kind: "quiz", path: rel }, chapterNumber: null };
  if (pathOnly === "/lezione") return { view: { kind: "waiting", path: rel }, chapterNumber: null };
  // La home (e le pagine senza lezione dentro) non si riapre: `path` resta vuoto.
  return { view: { kind: "home", path: pathOnly === "" ? null : rel }, chapterNumber: null };
}

export function LessonProvider({
  base,
  school,
  initial,
  children,
}: {
  base: string;
  school: string;
  /** Letto dal server al primo caricamento; null = chi entra non guida lezioni (o Aula spenta). */
  initial: AulaLessonHome | null;
  children: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname() ?? "";
  const search = useSearchParams();
  const rel = pathname.startsWith(base) ? pathname.slice(base.length) : pathname;
  const slideParam = search?.get("slide");
  const slide = slideParam ? Number(slideParam) || null : null;
  const relFull = `${rel}${search && search.toString() ? `?${search.toString()}` : ""}`;

  const enabled = initial !== null;
  const [lesson, setLesson] = useState<LessonSnapshot | null>(initial?.lesson ?? null);
  const [agenda, setAgenda] = useState<AgendaLessonProposal | null>(initial?.agenda ?? null);
  const [offset, setOffset] = useState(() => (initial ? new Date(initial.now).getTime() - Date.now() : 0));
  const [online, setOnline] = useState(true);
  const [otherTab, setOtherTab] = useState(false);
  const [returnTo, setReturnTo] = useState<string | null>(null);
  const [finished, setFinished] = useState<LessonSummary | null>(null);
  const [confirming, setConfirming] = useState(false);
  const askTerminate = useCallback(() => setConfirming(true), []);
  const [warning, setWarning] = useState<{ kind: string; startsAt: string } | null>(null);
  const [tabId] = useState(() => (typeof window === "undefined" ? "ssr" : readTabId()));

  // Riaprendo Aula (refresh o scheda richiusa) si torna alla schermata della lezione, senza passare dalla home.
  const resumeTarget = (() => {
    const v = initial?.lesson?.view;
    if (!initial?.lesson || initial.lesson.status !== "RUNNING" || !v) return null;
    const path = v.kind === "waiting" ? "/lezione" : (v.path ?? null);
    if (path === null || path === "" || rel !== "") return null;
    return path;
  })();
  const [resuming, setResuming] = useState(resumeTarget !== null);
  const [toast, setToast] = useState(() => !!initial?.lesson && initial.lesson.status === "RUNNING");

  useEffect(() => {
    if (!resumeTarget) return;
    router.replace(`${base}${resumeTarget}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (resuming && rel !== "") setResuming(false);
  }, [rel, resuming]);
  useEffect(() => {
    if (!resuming) return;
    // Se la schermata di prima non c'è più, dopo poco si mostra la home.
    const t = setTimeout(() => setResuming(false), 1500);
    return () => clearTimeout(t);
  }, [resuming]);

  const lessonRef = useRef(lesson);
  lessonRef.current = lesson;
  const code = lesson && lesson.status === "RUNNING" ? lesson.code : null;

  // Ultimo `rev` accolto: una risposta partita prima (battito lento) non riporta indietro argomento o fine.
  const lastRev = useRef<{ code: string; rev: number } | null>(null);
  const absorb = useCallback((snap: LessonSnapshot | null) => {
    setOnline(true);
    if (snap) {
      setOffset(new Date(snap.now).getTime() - Date.now());
      const last = lastRev.current;
      if (last && last.code === snap.code && snap.rev < last.rev) return;
      lastRev.current = { code: snap.code, rev: snap.rev };
      setOtherTab(snap.console === "other");
    } else {
      lastRev.current = null;
      setOtherTab(false);
    }
    setLesson(snap && snap.status === "RUNNING" ? snap : null);
  }, []);

  const [agendaReady, setAgendaReady] = useState(true);
  const refresh = useCallback(async () => {
    if (!enabled) return;
    try {
      const home = await lessonApi.home(tabId);
      setOffset(new Date(home.now).getTime() - Date.now());
      absorb(home.lesson);
      setAgenda(home.agenda);
    } catch (e) {
      if (e instanceof LessonApiError && e.code === "NETWORK") setOnline(false);
    } finally {
      // Anche senza rete si torna all'ultimo noto: lo skeleton non resta mai per sempre.
      setAgendaReady(true);
    }
  }, [enabled, tabId, absorb]);

  // L'Aula è sempre allineata all'agenda (Tiziano 29/12/2026: lezione spostata alle 18 → «adesso», Aula aperta senza
  // ricaricare diceva «Nessuna lezione»). Causa: il menu della web app fa `router.prefetch` di Aula e Next tiene quel
  // payload (layout compreso, con la lezione letta allora) fino a 5 minuti; qui si rileggeva solo dopo 30 s.
  // Ora all'ingresso si rilegge sempre; se i dati del layout sono vecchi la card aspetta la risposta con lo skeleton
  // (prima del primo disegno: niente lampo del dato vecchio), altrimenti resta e cambia in dissolvenza.
  useLayoutEffect(() => {
    if (!enabled) return;
    // Età dei dati del layout sull'orologio del PC (uno scarto di qualche secondo costa al massimo uno skeleton breve).
    if (initial && Date.now() - new Date(initial.now).getTime() > STALE_INITIAL_MS && !initial.lesson) {
      setAgendaReady(false);
    }
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Tornando alla home di Aula (navigazione nel client) si rilegge di nuovo, senza skeleton.
  const atHome = rel === "";
  const seenHome = useRef(atHome);
  useEffect(() => {
    if (atHome && !seenHome.current) void refresh();
    seenHome.current = atHome;
  }, [atHome, refresh]);

  // ── Secondi per capitolo (solo in primo piano) ─────────────────────────────
  const chapterIds = useRef(new Map<number, string>());
  const currentChapter = useRef<string | null>(null);
  const segStart = useRef<number | null>(null);
  const acc = useRef<Record<string, number>>({});
  const flush = useCallback(() => {
    const now = Date.now();
    if (segStart.current !== null && currentChapter.current && document.visibilityState === "visible") {
      const id = currentChapter.current;
      acc.current[id] = (acc.current[id] ?? 0) + (now - segStart.current) / 1000;
    }
    segStart.current = document.visibilityState === "visible" ? now : null;
  }, []);

  // ── Battito ────────────────────────────────────────────────────────────────
  const failures = useRef(0);
  const beat = useCallback(async () => {
    const c = lessonRef.current;
    if (!c || c.status !== "RUNNING") return;
    flush();
    const sent: Record<string, number> = {};
    for (const [id, v] of Object.entries(acc.current)) {
      const whole = Math.floor(v);
      if (whole > 0) sent[id] = whole;
    }
    try {
      const snap = await lessonApi.heartbeat(c.code, {
        tabId,
        foreground: document.visibilityState === "visible",
        secs: sent,
      });
      for (const [id, v] of Object.entries(sent)) acc.current[id] = Math.max(0, (acc.current[id] ?? 0) - v);
      failures.current = 0;
      absorb(snap);
      // L'avviso lo calcola solo il battito: le altre risposte non lo toccano.
      setWarning((w) => {
        const next = snap.warning ?? null;
        return w?.kind === next?.kind && w?.startsAt === next?.startsAt ? w : next;
      });
    } catch (e) {
      if (e instanceof LessonApiError && (e.code === "SESSION_ENDED" || e.code === "NOT_FOUND" || e.code === "FORBIDDEN")) {
        absorb(null);
        void refresh();
        return;
      }
      failures.current += 1;
      setOnline(false);
    }
  }, [tabId, flush, absorb, refresh]);

  useEffect(() => {
    if (!code) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const loop = async () => {
      await beat();
      if (stop) return;
      const bg = document.visibilityState !== "visible";
      // Senza rete si riprova con attese crescenti (5, 10, 20 s…), mai oltre il passo normale.
      const retry = failures.current ? Math.min(5_000 * 2 ** (failures.current - 1), bg ? BEAT_BG_MS : BEAT_FG_MS) : 0;
      timer = setTimeout(loop, retry || (bg ? BEAT_BG_MS : BEAT_FG_MS));
    };
    void loop();
    const onVis = () => {
      flush();
      if (document.visibilityState === "visible") {
        clearTimeout(timer);
        void loop();
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      stop = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [code, beat, flush]);

  // Senza lezione: la home si rilegge ogni 30 s a scheda visibile (alle 17:30 arriva «Avvia lezione»), e subito quando
  // la finestra torna in primo piano (scheda o app cambiata, agenda modificata altrove).
  useEffect(() => {
    if (!enabled || code) return;
    let last = 0;
    const again = () => {
      if (document.visibilityState !== "visible") return;
      // visibilitychange e focus arrivano insieme: una lettura sola.
      if (Date.now() - last < 1_000) return;
      last = Date.now();
      void refresh();
    };
    const t = setInterval(again, HOME_POLL_MS);
    document.addEventListener("visibilitychange", again);
    window.addEventListener("focus", again);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", again);
      window.removeEventListener("focus", again);
    };
  }, [enabled, code, refresh]);

  // Sala d'attesa: QR che ruota e nomi che entrano, ogni 3 s (sola lettura).
  const waiting = rel === "/lezione";
  useEffect(() => {
    if (!code || !waiting || otherTab) return;
    const t = setInterval(async () => {
      try {
        absorb(await lessonApi.current(tabId));
      } catch (e) {
        if (e instanceof LessonApiError && e.code === "NETWORK") setOnline(false);
      }
    }, WAITING_POLL_MS);
    return () => clearInterval(t);
  }, [code, waiting, otherTab, tabId, absorb]);

  // ── Vista e capitolo: seguono il percorso ──────────────────────────────────
  const { view, chapterNumber } = useMemo(() => viewOf(relFull, slide), [relFull, slide]);
  const viewKey = JSON.stringify(view);
  useEffect(() => {
    if (!code || otherTab) return;
    const t = setTimeout(() => {
      lessonApi.view(code, tabId, view).catch((e) => {
        if (e instanceof LessonApiError && e.code === "CONSOLE_TAKEN") setOtherTab(true);
      });
    }, 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, viewKey, otherTab, tabId]);

  useEffect(() => {
    flush();
    if (!chapterNumber) {
      currentChapter.current = null;
      return;
    }
    currentChapter.current = chapterIds.current.get(chapterNumber) ?? null;
    if (!code || otherTab) return;
    let cancelled = false;
    lessonApi
      .chapter(code, tabId, chapterNumber)
      .then((snap) => {
        chapterIds.current.set(snap.opened.number, snap.opened.chapterId);
        // L'argomento è del server: si accoglie anche se nel frattempo si è tornati alla home.
        absorb(snap);
        if (cancelled) return;
        flush();
        currentChapter.current = snap.opened.chapterId;
      })
      .catch((e) => {
        if (e instanceof LessonApiError && e.code === "CONSOLE_TAKEN") setOtherTab(true);
      });
    return () => {
      cancelled = true;
    };
  }, [chapterNumber, code, otherTab, tabId, flush, absorb]);

  const adopt = useCallback(
    (snap: LessonSnapshot) => {
      absorb(snap);
      setAgenda(null);
    },
    [absorb],
  );

  const end = useCallback(async () => {
    const c = lessonRef.current;
    if (!c) return;
    await lessonApi.end(c.code);
    setLesson(null);
    setWarning(null);
    void refresh();
  }, [refresh]);

  const terminate = useCallback(async () => {
    const c = lessonRef.current;
    if (!c) return;
    const summary = await lessonApi.end(c.code);
    // La lezione sparisce quando «Lezione finita» è già a schermo (effetto sotto): niente capsula che salta prima.
    // Foglio chiuso e pagina nuova nella stessa transizione: «Termina lezione» resta coi puntini fino all'arrivo.
    startTransition(() => {
      setFinished(summary);
      setConfirming(false);
      router.push(`${base}/lezione/finita?code=${encodeURIComponent(c.code)}`);
    });
  }, [router, base]);

  useEffect(() => {
    if (!finished || !rel.startsWith("/lezione/finita")) return;
    if (lessonRef.current?.code !== finished.code) return;
    setLesson(null);
    setWarning(null);
    lastRev.current = null;
    void refresh();
  }, [finished, rel, refresh]);

  const setEndsAt = useCallback(
    async (endsAt: string) => {
      const c = lessonRef.current;
      if (!c) return;
      absorb(await lessonApi.patchEndsAt(c.code, endsAt));
      // La riga d'avviso dipende dalla fine: il battito la ricalcola subito.
      setWarning(null);
    },
    [absorb],
  );

  const takeHere = useCallback(async () => {
    const c = lessonRef.current;
    if (!c) return;
    const snap = await lessonApi.takeConsole(c.code, tabId);
    absorb(snap);
    // La schermata dove era rimasta la lezione, anche se questa scheda era altrove.
    const v = snap.view;
    const path = v?.kind === "waiting" ? "/lezione" : (v?.path ?? null);
    if (path !== null && path !== relFull) router.replace(`${base}${path}`);
  }, [tabId, absorb, router, base, relFull]);

  const value = useMemo<LessonCtx>(
    () => ({
      enabled,
      lesson,
      agenda,
      agendaReady,
      offset,
      online,
      returnTo,
      setReturnTo,
      adopt,
      refresh,
      end,
      terminate,
      finished,
      setEndsAt,
      warning,
      askTerminate,
      confirming,
      tabId,
    }),
    [
      enabled,
      lesson,
      agenda,
      agendaReady,
      offset,
      online,
      returnTo,
      adopt,
      refresh,
      end,
      terminate,
      finished,
      setEndsAt,
      warning,
      askTerminate,
      confirming,
      tabId,
    ],
  );

  return (
    <Ctx.Provider value={value}>
      <div style={{ display: "contents" }} className={resuming ? l.resuming : undefined}>
        {children}
      </div>
      {toast && lesson ? <LessonResumedToast count={lesson.present.count} onDone={() => setToast(false)} /> : null}
      {otherTab && lesson ? <OtherTabScreen school={school} onContinue={takeHere} /> : null}
      <TerminateSheet
        open={confirming && !!lesson}
        present={lesson?.present.count ?? 0}
        quizOpen={!!lesson?.quiz}
        onClose={() => setConfirming(false)}
        onConfirm={terminate}
      />
    </Ctx.Provider>
  );
}
