"use client";

import * as React from "react";

import { IcoChev, IcoDots, IconBtn, Menu, MenuItem, MenuSep } from "@/components/agenda-v3/kit";
import type { RoadDetail } from "@/lib/autoscuole/road/client";
import { cn } from "@/lib/utils";
import { RoadSessionDetail, type RoadSessionInfo } from "./RoadSessionDetail";
import { peek, sessionKey, warmSession } from "./road-cache";
import { PANE_FADE_MS, RoadFadeStack, useRoad } from "./road-frame";
import { normalizeRoadFrom, readList, rememberPrev, ROAD_VIEW_LABEL, roadViewHref, safeBack, sessionHref, studentHref } from "./road-nav";
import { RoadBackLink } from "./road-nav-ui";
import { firstName, romeYmd } from "./road-ui";

/**
 * Le guide registrate aperte una dopo l'altra. La riga in alto (ritorno, su e
 * giù, «…») è una sola e resta ferma: passando da una guida all'altra sfuma
 * soltanto ciò che sta sotto.
 */
export function RoadSessions({ id, query }: { id: string | null; query: string }) {
  const { locale, go } = useRoad();
  const on = id !== null;

  // chiudendo, la guida resta in scena finché la colonna non è sfumata
  const [held, setHeld] = React.useState(() => ({ id, query }));
  if (id && (held.id !== id || held.query !== query)) setHeld({ id, query });
  React.useEffect(() => {
    if (on) return;
    const t = window.setTimeout(() => setHeld({ id: null, query: "" }), PANE_FADE_MS + 40);
    return () => window.clearTimeout(t);
  }, [on]);
  const shown = id ?? held.id;
  const params = new URLSearchParams(id ? query : held.query);
  const from = normalizeRoadFrom(params.get("from"));
  const back = safeBack(params.get("back"));

  const [info, setInfo] = React.useState<RoadSessionInfo | null>(null);
  const queries = React.useRef(new Map<string, string>());
  if (id) queries.current.set(id, query);

  /* ── su e giù nella lista da cui si è aperta (REG-719) ── */
  const [list, setList] = React.useState<string[]>([]);
  React.useLayoutEffect(() => {
    if (on) setList(readList());
  }, [on, id]);
  const pos = shown ? list.indexOf(shown) : -1;
  const prevId = pos > 0 ? list[pos - 1] : undefined;
  const nextId = pos >= 0 && pos < list.length - 1 ? list[pos + 1] : undefined;
  const goTo = React.useCallback(
    (to: string | undefined) => {
      if (to) go(sessionHref(locale, to, from, back), { replace: true });
    },
    [go, locale, from, back],
  );
  React.useEffect(() => {
    if (!on) return;
    // le vicine arrivano prima del clic
    warmSession(nextId);
    warmSession(prevId);
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.metaKey || e.ctrlKey || e.altKey || (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) || t?.isContentEditable) return;
      if (e.key === "k") goTo(prevId);
      if (e.key === "j") goTo(nextId);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [on, goTo, prevId, nextId]);

  const lesson = shown ? peek<RoadDetail>(sessionKey(shown))?.lesson : undefined;
  const studentId = info?.studentId ?? lesson?.student?.id ?? null;
  const backLabel = from === "student" ? lesson?.student?.name ?? info?.studentName ?? "Allievo" : ROAD_VIEW_LABEL[from];
  const backHref = back ?? (from === "student" && studentId ? studentHref(locale, studentId) : roadViewHref(locale, from === "student" ? "history" : from));
  const leave = (href: string) => {
    rememberPrev();
    go(href);
  };

  return (
    <div
      inert={!on}
      className={cn(
        "transition-[opacity,visibility] duration-200 ease-v2 lg:absolute lg:inset-0 lg:flex lg:flex-col",
        on ? "visible relative opacity-100" : "invisible absolute inset-0 opacity-0 max-lg:overflow-hidden",
      )}
    >
      {shown ? (
        <>
          <div className="flex h-11 shrink-0 items-center">
            <RoadBackLink href={backHref} label={backLabel} className="mr-auto" />
            {pos >= 0 && list.length > 1 ? (
              <div className="flex items-center" data-testid="road-detail-stepper">
                <span className="sr-only">
                  {pos + 1} di {list.length}
                </span>
                <StepButton label="Guida prima" hint={prevId ? `Guida prima, ${pos} di ${list.length} (K)` : undefined} disabled={!prevId} onClick={() => goTo(prevId)}>
                  <IcoChev size={18} className="-rotate-90 !text-current" />
                </StepButton>
                <StepButton label="Guida dopo" hint={nextId ? `Guida dopo, ${pos + 2} di ${list.length} (J)` : undefined} disabled={!nextId} onClick={() => goTo(nextId)}>
                  <IcoChev size={18} className="rotate-90 !text-current" />
                </StepButton>
              </div>
            ) : null}
            <DetailMenu
              info={info}
              onAgenda={() => info && leave(`/${locale}/user/autoscuole?tab=agenda&date=${romeYmd(info.startsAt)}`)}
              onAllGuides={() => studentId && leave(roadViewHref(locale, "history", { student: studentId, days: "all" }))}
              onStudent={() => studentId && leave(studentHref(locale, studentId))}
            />
          </div>
          <div className="relative lg:min-h-0 lg:flex-1">
            <RoadFadeStack
              held
              id={shown}
              render={(x, top) => {
                const q = new URLSearchParams(queries.current.get(x) ?? "");
                return <RoadSessionDetail sessionId={x} backHref={backHref} initialWho={q.get("who")} active={on && top} onInfo={setInfo} />;
              }}
            />
          </div>
        </>
      ) : null}
    </div>
  );
}

/** «…» della testata: menu del kit ancorato al bottone. */
function DetailMenu({ info, onAllGuides, onStudent, onAgenda }: { info: RoadSessionInfo | null; onAllGuides: () => void; onStudent: () => void; onAgenda: () => void }) {
  const ref = React.useRef<HTMLButtonElement>(null);
  const [open, setOpen] = React.useState(false);
  const run = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };
  const name = info?.studentId ? firstName(info.studentName) : null;
  return (
    <>
      <IconBtn
        ref={ref}
        label="Altre azioni"
        aria-haspopup="menu"
        aria-expanded={open}
        data-testid="road-detail-more"
        disabled={!info}
        onClick={() => setOpen((v) => !v)}
        className="!size-11 -mr-2.5 shrink-0"
      >
        <IcoDots />
      </IconBtn>
      <Menu open={open} onClose={() => setOpen(false)} anchor={ref}>
        {info?.useAsExam ? (
          <MenuItem onClick={run(info.useAsExam)} sub="Scegli il tratto sulla mappa">
            <span data-testid="road-use-as-exam">Usa come percorso d&apos;esame</span>
          </MenuItem>
        ) : null}
        {info?.useAsExam ? <MenuSep /> : null}
        <MenuItem onClick={run(onAgenda)}>Apri in agenda</MenuItem>
        {name ? <MenuItem onClick={run(onAllGuides)}>Tutte le guide di {name}</MenuItem> : null}
        {name ? <MenuItem onClick={run(onStudent)}>Scheda di {name}</MenuItem> : null}
      </Menu>
    </>
  );
}

function StepButton({ label, hint, disabled, onClick, children }: { label: string; hint?: string; disabled: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={hint}
      disabled={disabled}
      onClick={onClick}
      className="grid h-11 w-9 cursor-pointer place-items-center rounded-[var(--radius)] text-ink-2 transition-[background-color,color,opacity] duration-200 hover:bg-[#f7f7f7] hover:text-ink disabled:cursor-default disabled:opacity-30 disabled:hover:bg-transparent max-lg:w-11"
    >
      {children}
    </button>
  );
}
