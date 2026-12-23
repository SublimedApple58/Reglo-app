"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale } from "next-intl";
import { useAtomValue } from "jotai";

import { companyAtom } from "@/atoms/company.store";
import { roadApi, type RoadExamRoute } from "@/lib/autoscuole/road/client";
import { groupExamRoutesByExaminer, NO_EXAMINER_KEY } from "@/lib/autoscuole/road/road-exam";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { Btn, Check, FieldInput, IcoDots, IconBtn, IcoPlus, Menu, MenuItem, MenuSep, SidePanel, TextLink } from "@/components/agenda-v3/kit";
import { NameAvatar } from "@/components/ui/name-avatar";
import { RowLink } from "@/components/pages/Autoscuole/instructors-v2/shared";
import { cn } from "@/lib/utils";
import { km } from "./road-ui";
import { loadRoutes, peek, remember, ROUTES_KEY } from "./road-cache";
import { FADE, LINK_PRIMARY, RoadEmpty, RoadSectionTitle, RoadToolbar, RowsSkeleton } from "./road-v2";

/**
 * Road › «Percorsi d'esame» (REG-645; dal REG-716 è una tab di Road, prima
 * stava in Impostazioni › Reglo Road): lista dei
 * percorsi dell'autoscuola (nome, sede, patenti, km), apertura dell'editor a
 * pagina intera, archivio e ripristino. Archiviare non cancella: il percorso
 * esce dalla mappa dei punti critici e dal giro.
 * UI v2: la riga intera apre l'editor, le altre azioni nel menu «…»; gli
 * esaminatori si assegnano nel pannello laterale.
 */
export function RoadExamRoutesSection() {
  const locale = useLocale();
  const router = useRouter();
  const toast = useFeedbackToast();
  const editorBase = `/${locale}/user/autoscuole/road/percorsi`;
  const [routes, setRoutes] = React.useState<RoadExamRoute[] | null>(() => peek<RoadExamRoute[]>(ROUTES_KEY) ?? null);
  const [showArchived, setShowArchived] = React.useState(false);
  const [busy, setBusy] = React.useState<string | null>(null);

  const load = React.useCallback(
    (fresh = false) => {
      const p = fresh ? roadApi.examRoutes(undefined, { archived: true }).then((r) => remember(ROUTES_KEY, r)) : loadRoutes();
      return p.then(setRoutes).catch((e: unknown) => {
        setRoutes((cur) => cur ?? []);
        toast.error({ description: e instanceof Error ? e.message : "Impossibile caricare i percorsi d'esame." });
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  React.useEffect(() => {
    // dato del prefetch subito, poi sempre fresco (l'editor può averlo cambiato)
    void load(Boolean(peek(ROUTES_KEY)));
  }, [load]);

  const active = React.useMemo(() => routes?.filter((r) => !r.archivedAt) ?? [], [routes]);
  // R4 (anteprima approvata il 10/11/2026): raggruppati per esaminatore; un
  // percorso con due esaminatori sta sotto entrambi, «Senza esaminatore» in fondo.
  const groups = React.useMemo(
    () =>
      groupExamRoutesByExaminer(
        active.map((r) => ({ ...r, examiners: r.examiners ?? [], examAt: r.examAt ?? null, createdAt: r.createdAt ?? "" })),
      ),
    [active],
  );
  const knownExaminers = React.useMemo(() => groups.filter((g) => g.name).map((g) => g.name!), [groups]);
  const company = useAtomValue(companyAtom);
  const isOwner = company?.role === "admin";
  const [assigning, setAssigning] = React.useState<RoadExamRoute | null>(null);
  const [assignOpen, setAssignOpen] = React.useState(false);
  const archived = routes?.filter((r) => r.archivedAt) ?? [];

  const act = async (r: RoadExamRoute, kind: "archive" | "restore") => {
    if (busy) return;
    setBusy(r.id);
    try {
      if (kind === "archive") await roadApi.archiveExamRoute(r.id);
      else await roadApi.updateExamRoute(r.id, { restore: true });
      await load(true);
      toast.success({ description: kind === "archive" ? "Percorso archiviato." : "Percorso ripristinato." });
    } catch (e) {
      toast.error({ description: e instanceof Error ? e.message : "Operazione non riuscita." });
    } finally {
      setBusy(null);
    }
  };

  return (
    <section data-testid="road-exam-routes">
      <RoadToolbar
        left={routes && active.length ? (active.length === 1 ? "1 percorso" : `${active.length} percorsi`) : null}
        right={
          <Link href={`${editorBase}/nuovo`} data-testid="road-exam-new" className={`${LINK_PRIMARY} page-cta`}>
            <IcoPlus />
            <span className="max-sm:hidden">Nuovo percorso</span>
            <span className="sm:hidden">Nuovo</span>
          </Link>
        }
      />

      {!routes ? (
        <div className="border-t border-[#ebebeb]">
          <RowsSkeleton rows={4} lead={false} />
        </div>
      ) : null}
      {routes && active.length === 0 ? (
        <RoadEmpty testId="road-exam-routes-empty" title="Ancora nessun percorso d'esame">
          Disegnalo sulla mappa, oppure ricavalo da una guida: apri una guida dello Storico e scegli «Usa come percorso
          d&apos;esame» dal menu.
        </RoadEmpty>
      ) : null}

      {routes ? (
        <div className={FADE}>
          {groups.map((g, gi) => (
            <div key={g.key || "none"} className={cn(gi > 0 && "mt-8")} data-testid="road-exam-group">
              <div className="flex items-center gap-3 pb-3">
                {g.name ? <NameAvatar name={g.name} size={32} /> : null}
                <RoadSectionTitle
                  className="min-w-0 flex-1"
                  title={<span className="block truncate">{g.name ?? "Senza esaminatore"}</span>}
                  aside={[
                    g.routes.length === 1 ? "1 percorso" : `${g.routes.length} percorsi`,
                    g.name && g.lastExamAt ? `ultimo esame ${dayLabel(g.lastExamAt)}` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                />
              </div>
              <div className="border-t border-[#ebebeb]">
                {g.routes.map((r) => (
                  <Row key={`${g.key}:${r.id}`} route={r} href={`${editorBase}/${r.id}`}>
                    <RouteMenu
                      route={r}
                      busy={busy === r.id}
                      disabled={Boolean(busy)}
                      onEdit={() => router.push(`${editorBase}/${r.id}`)}
                      onAssign={
                        isOwner && g.key === NO_EXAMINER_KEY
                          ? () => {
                              setAssigning(r);
                              setAssignOpen(true);
                            }
                          : undefined
                      }
                      onArchive={() => void act(r, "archive")}
                    />
                  </Row>
                ))}
              </div>
            </div>
          ))}

          {archived.length ? (
            <div className="mt-6">
              <TextLink className="!font-normal !no-underline" onClick={() => setShowArchived((v) => !v)} aria-expanded={showArchived}>
                {showArchived ? "Nascondi archiviati" : `Archiviati (${archived.length})`}
              </TextLink>
              {showArchived ? (
                <div className={cn("mt-3 border-t border-[#ebebeb]", FADE)} data-testid="road-exam-archived">
                  {archived.map((r) => (
                    <Row key={r.id} route={r} muted>
                      <RowLink busy={busy === r.id} disabled={Boolean(busy)} onClick={() => void act(r, "restore")}>
                        Ripristina
                      </RowLink>
                    </Row>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      <SidePanel
        open={assignOpen}
        onClose={() => setAssignOpen(false)}
        contentKey={assigning?.id ?? "none"}
      >
        {assigning ? (
          <AssignExaminers
            key={assigning.id}
            route={assigning}
            known={knownExaminers}
            onClose={() => setAssignOpen(false)}
            onSaved={async () => {
              setAssignOpen(false);
              await load(true);
            }}
          />
        ) : null}
      </SidePanel>
    </section>
  );
}

function RouteMenu({
  route,
  busy,
  disabled,
  onEdit,
  onAssign,
  onArchive,
}: {
  route: RoadExamRoute;
  busy: boolean;
  disabled: boolean;
  onEdit: () => void;
  onAssign?: () => void;
  onArchive: () => void;
}) {
  const ref = React.useRef<HTMLButtonElement>(null);
  const [open, setOpen] = React.useState(false);
  const run = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };
  return (
    <>
      <IconBtn
        ref={ref}
        label={`Altre azioni per ${route.name}`}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        data-testid="road-exam-more"
        className="relative z-[1]"
      >
        {busy ? <span className="text-[13px]">…</span> : <IcoDots />}
      </IconBtn>
      <Menu open={open} onClose={() => setOpen(false)} anchor={ref}>
        <MenuItem onClick={run(onEdit)}>Modifica</MenuItem>
        {onAssign ? (
          <MenuItem onClick={run(onAssign)}>
            <span data-testid="road-exam-assign">Assegna esaminatori</span>
          </MenuItem>
        ) : null}
        <MenuSep />
        <MenuItem onClick={run(onArchive)}>
          <span aria-label={`Archivia ${route.name}`}>Archivia</span>
        </MenuItem>
      </Menu>
    </>
  );
}

function Row({
  route,
  href,
  muted,
  children,
}: {
  route: RoadExamRoute;
  /** La riga intera apre l'editor (link steso sotto i comandi). */
  href?: string;
  muted?: boolean;
  children: React.ReactNode;
}) {
  const meta = [
    route.origin === "exam" ? "Registrato con Road Exam" : null,
    route.examSite,
    route.licenseCategories.length ? `Patente ${route.licenseCategories.join(", ")}` : "Tutte le patenti",
    `${km(route.lengthMeters)} km`,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <div
      data-testid="road-exam-route-row"
      className={cn(
        "relative flex min-h-[76px] items-center gap-4 border-b border-[#ebebeb] py-3 transition-colors duration-200",
        href && "hover:bg-[#f7f7f7]",
      )}
    >
      {href ? <Link href={href} aria-label={`Modifica ${route.name}`} className="absolute inset-0 z-0" /> : null}
      <RouteThumb path={route.path} muted={muted} />
      <div className="min-w-0 flex-1">
        <span className={cn("block truncate text-[16px]", muted ? "text-[#6a6a6a]" : "text-[#222222]")}>{route.name}</span>
        <span className="line-clamp-2 block text-[14px] leading-[1.4] text-[#6a6a6a]">{meta}</span>
      </div>
      <div className="relative z-[1] flex shrink-0 items-center gap-1.5">{children}</div>
    </div>
  );
}

const MONTHS = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];
function dayLabel(iso: string) {
  const d = new Date(iso);
  if (d.toDateString() === new Date().toDateString()) return "oggi";
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

/**
 * R4: il titolare assegna gli esaminatori a un percorso che non li ha (i
 * percorsi disegnati, o registrati con un esame senza esaminatori scritti).
 * Nomi liberi come sull'esame (REG-640) più quelli già usati. UI v2: nel
 * pannello laterale del kit, Salva in fondo.
 */
function AssignExaminers({
  route,
  known,
  onClose,
  onSaved,
}: {
  route: RoadExamRoute;
  known: string[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const toast = useFeedbackToast();
  const [picked, setPicked] = React.useState<string[]>(route.examiners ?? []);
  const [typed, setTyped] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const toggle = (n: string) => setPicked((cur) => (cur.includes(n) ? cur.filter((x) => x !== n) : [...cur, n]));
  const ready = picked.length > 0 || Boolean(typed.trim());
  const save = async () => {
    const names = [...picked, ...(typed.trim() ? [typed.trim()] : [])];
    if (!names.length || saving) return;
    setSaving(true);
    try {
      await roadApi.updateExamRoute(route.id, { examiners: names });
      await onSaved();
    } catch (e) {
      toast.error({ description: e instanceof Error ? e.message : "Esaminatori non salvati." });
    } finally {
      setSaving(false);
    }
  };
  return (
    <div data-testid="road-exam-assign-panel" role="group" aria-label="Esaminatori del percorso">
      <h2 className="text-[22px] font-semibold leading-7 tracking-[-0.4px] text-[#222222]">Esaminatori</h2>
      <p className="mt-1 truncate text-[15px] text-[#6a6a6a]">{route.name}</p>
      <FieldInput
        className="mt-6"
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && void save()}
        maxLength={80}
        placeholder="Scrivi un nome"
        aria-label="Nome dell'esaminatore"
      />
      {known.length ? (
        <>
          <RoadSectionTitle title="Già usati" className="mt-8" />
          <div className="mt-2">
            {known.map((n) => (
              <Check key={n} checked={picked.includes(n)} onChange={() => toggle(n)} face={{ name: n }}>
                {n}
              </Check>
            ))}
          </div>
        </>
      ) : null}
      <div className="mt-8 flex justify-end gap-2">
        <Btn variant="secondary" onClick={onClose}>
          Annulla
        </Btn>
        <Btn variant="primary" onClick={() => void save()} disabled={!ready} loading={saving}>
          Salva
        </Btn>
      </div>
    </div>
  );
}

/** Miniatura della forma del percorso (proiezione locale, senza mappa). Usata anche dalla tab Road dell'allievo. */
export function RouteThumb({
  path,
  parts,
  muted,
  color,
  width: W = 56,
  height: H = 42,
}: {
  /** REG-801: tratti staccati (ognuno riparte da capo); `path` resta l'insieme, per le misure. */
  parts?: Array<Array<[number, number]>>;
  path: Array<[number, number]>;
  muted?: boolean;
  /** REG-823: il colore della guida nella scheda allievo (lo stesso della mappa d'insieme). */
  color?: string;
  width?: number;
  height?: number;
}) {
  const pad = 6;
  let d = "";
  if (path.length >= 2) {
    const lat0 = (path[0][0] * Math.PI) / 180;
    const xs = path.map((p) => p[1] * Math.cos(lat0));
    const ys = path.map((p) => -p[0]);
    const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const s = Math.min((W - pad * 2) / (maxX - minX || 1), (H - pad * 2) / (maxY - minY || 1));
    const ox = (W - (maxX - minX) * s) / 2;
    const oy = (H - (maxY - minY) * s) / 2;
    const starts = new Set<number>();
    let n = 0;
    for (const g of parts ?? []) {
      starts.add(n);
      n += g.length;
    }
    d = xs
      .map((x, i) => `${i && !starts.has(i) ? "L" : "M"}${(ox + (x - minX) * s).toFixed(1)},${(oy + (ys[i] - minY) * s).toFixed(1)}`)
      .join("");
  }
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="shrink-0 rounded-[var(--radius)] bg-[#f7f7f7]" aria-hidden>
      {d ? (
        <path d={d} fill="none" stroke={muted ? "#9a9a9a" : color ?? "#222222"} strokeWidth={color ? 2.4 : 2.2} strokeLinecap="round" strokeLinejoin="round" />
      ) : (
        <path d="M14 30c6-12 14 2 20-8s8-6 8-6" fill="none" stroke="#c9c2b3" strokeWidth={2.2} strokeDasharray="3 4" strokeLinecap="round" />
      )}
    </svg>
  );
}
