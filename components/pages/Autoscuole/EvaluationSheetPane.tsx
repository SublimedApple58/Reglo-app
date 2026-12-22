"use client";

import React from "react";
import { Reorder, useDragControls } from "motion/react";

import {
  getEvaluationSheet,
  saveEvaluationSheet,
} from "@/lib/actions/autoscuole-evaluation.actions";
import {
  BASE_EVALUATION_TEMPLATE,
  DEFAULT_EVALUATION_SCALE,
  MAX_EVALUATION_ITEMS,
  MAX_EVALUATION_LABEL_LENGTH,
  type EvaluationScale,
} from "@/lib/autoscuole/evaluation-sheet";
import { InlineToggle } from "@/components/ui/inline-toggle";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { SkBar } from "@/components/ui/skeleton-v2";
import { Btn, IcoDots, Menu, MenuItem } from "@/components/agenda-v3/kit";
import { IcoChevR, RowLink, SectionHead } from "@/components/pages/Autoscuole/instructors-v2/shared";
import { FADE, PanelTitle, SettingRow, SettingsSidePanel } from "@/components/pages/Autoscuole/settings-v2/atoms";
import { AddButton, FloatingField } from "@/components/pages/Autoscuole/settings-v2/AddButton";
import { cn } from "@/lib/utils";

// ─── Types ───────────────────────────────────────────────────────────────────

/** Voce salvata. `key` resta stabile anche quando una voce nuova riceve l'id dal server. */
type Item = {
  key: string;
  id?: string;
  label: string;
  scaleMax: EvaluationScale;
};

type ServerItem = { id: string; label: string; scaleMax: number };

const newKey = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `tmp-${Math.random().toString(36).slice(2)}`;

const asScale = (n: number): EvaluationScale => (n === 3 ? 3 : DEFAULT_EVALUATION_SCALE);

/** Il server restituisce le voci nell'ordine inviato: le chiavi restano quelle di prima. */
const fromServer = (server: ServerItem[], sent: Item[]): Item[] =>
  server.map((s, i) => ({
    key: sent[i]?.key ?? s.id,
    id: s.id,
    label: s.label,
    scaleMax: asScale(s.scaleMax),
  }));

const orderOf = (list: Item[]) => list.map((i) => i.key).join("|");

// ─── Icone ───────────────────────────────────────────────────────────────────

const IcoGrip = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
    <circle cx="9" cy="6" r="1.5" />
    <circle cx="15" cy="6" r="1.5" />
    <circle cx="9" cy="12" r="1.5" />
    <circle cx="15" cy="12" r="1.5" />
    <circle cx="9" cy="18" r="1.5" />
    <circle cx="15" cy="18" r="1.5" />
  </svg>
);

/** Stelline VUOTE come sul telefono: l'istruttore parte da zero e tocca solo ciò che valuta. */
function EmptyStars({ total }: { total: number }) {
  return (
    <span className="flex items-center gap-1.5" aria-hidden>
      {Array.from({ length: total }, (_, i) => (
        <svg key={i} width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#b0b0b0" strokeWidth="1.6" strokeLinejoin="round">
          <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9z" />
        </svg>
      ))}
    </span>
  );
}

// ─── Riga voce ───────────────────────────────────────────────────────────────

function ItemRow({
  item,
  locked,
  onEdit,
  onMenu,
  onDragEnd,
}: {
  item: Item;
  locked: boolean;
  onEdit: () => void;
  onMenu: (anchor: HTMLElement) => void;
  onDragEnd: () => void;
}) {
  // dragListener={false} + controls sulla maniglia: il trascinamento parte solo da lì.
  const controls = useDragControls();
  return (
    <Reorder.Item
      value={item}
      dragListener={false}
      dragControls={controls}
      onDragEnd={onDragEnd}
      data-testid="evaluation-item-row"
      className="relative list-none rounded-[14px] bg-white transition-colors duration-150 ease-v2 hover:bg-tile"
      whileDrag={{ scale: 1.01, boxShadow: "0 6px 16px rgba(0,0,0,0.12)", zIndex: 1 }}
    >
      <div className="flex items-center gap-4 py-4">
        <button
          type="button"
          onPointerDown={(e) => !locked && controls.start(e)}
          className={cn(
            "-ml-1 flex h-10 w-6 shrink-0 touch-none cursor-grab items-center justify-center text-[#b0b0b0] transition-colors hover:text-[#222222] active:cursor-grabbing",
            locked && "cursor-default hover:text-[#b0b0b0]",
          )}
          aria-label={`Sposta ${item.label}`}
        >
          <IcoGrip />
        </button>
        {/* riga del mobile: il tocco sul testo apre la voce, chevron a destra */}
        <button type="button" onClick={onEdit} className="-my-2 flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-[12px] py-2 text-left">
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[16px] leading-5 text-ink">{item.label}</span>
            <span className="mt-0.5 block text-[14px] leading-[18px] text-ink-2">{item.scaleMax} stelline</span>
          </span>
          <span className="shrink-0 text-ink-2">
            <IcoChevR size={20} />
          </span>
        </button>
        <button
          type="button"
          aria-label={`Altre azioni per ${item.label}`}
          aria-haspopup="menu"
          onClick={(e) => onMenu(e.currentTarget)}
          className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-full text-[#222222] transition-colors hover:bg-[#f7f7f7]"
        >
          <IcoDots />
        </button>
      </div>
    </Reorder.Item>
  );
}

// ─── Pane ────────────────────────────────────────────────────────────────────

/**
 * Impostazioni › Pagellino v2 (piano 004 fase 9, tavole 01–02). Interruttore,
 * voci in righe di solo testo (trascinabili), «Modifica» e «Aggiungi voce»
 * aprono il pannello laterale. Ogni modifica salva subito: `saveEvaluationSheet`
 * sostituisce l'elenco intero, quindi si manda sempre l'elenco aggiornato.
 */
export function EvaluationSheetPane() {
  const toast = useFeedbackToast();
  const [loading, setLoading] = React.useState(true);
  const [enabled, setEnabled] = React.useState(false);
  const [items, setItems] = React.useState<Item[]>([]);
  /** Un salvataggio alla volta: mentre va, niente trascinamenti né altre scritture. */
  const [busy, setBusy] = React.useState(false);
  const [templateBusy, setTemplateBusy] = React.useState(false);
  const saved = React.useRef<Item[]>([]);
  const itemsRef = React.useRef<Item[]>([]);
  itemsRef.current = items;

  // Pannello: la voce resta dopo la chiusura, così il contenuto non cambia mentre scorre via.
  const [panelOpen, setPanelOpen] = React.useState(false);
  const [editKey, setEditKey] = React.useState<string | null>(null);
  const [panelSeq, setPanelSeq] = React.useState(0);
  const [dName, setDName] = React.useState("");
  const [dScale, setDScale] = React.useState<EvaluationScale>(DEFAULT_EVALUATION_SCALE);
  const [panelSaving, setPanelSaving] = React.useState(false);

  const menuAnchor = React.useRef<HTMLElement | null>(null);
  const [menuFor, setMenuFor] = React.useState<Item | null>(null);
  const [menuOpen, setMenuOpen] = React.useState(false);

  React.useEffect(() => {
    let alive = true;
    (async () => {
      const res = await getEvaluationSheet();
      if (!alive) return;
      if (res.success) {
        const list = res.data.items.map((i) => ({ key: i.id, id: i.id, label: i.label, scaleMax: asScale(i.scaleMax) }));
        setEnabled(res.data.enabled);
        setItems(list);
        saved.current = list;
      }
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, []);

  /** Salva enabled + elenco intero; null = rifiutato (il messaggio lo mostra già). */
  const persist = async (nextEnabled: boolean, next: Item[]): Promise<Item[] | null> => {
    setBusy(true);
    const res = await saveEvaluationSheet({
      enabled: nextEnabled,
      items: next.map((i) => ({ id: i.id, label: i.label, scaleMax: i.scaleMax })),
    });
    setBusy(false);
    if (!res.success) {
      toast.error({ description: res.message ?? "Impossibile salvare il pagellino." });
      return null;
    }
    const list = fromServer(res.data.items, next);
    saved.current = list;
    setItems(list);
    return list;
  };

  const toggle = async () => {
    if (busy) return;
    const next = !enabled;
    setEnabled(next);
    const ok = await persist(next, itemsRef.current);
    if (!ok) setEnabled(!next);
  };

  const saveOrder = async () => {
    const current = itemsRef.current;
    if (orderOf(current) === orderOf(saved.current)) return;
    const before = saved.current;
    const ok = await persist(enabled, current);
    if (!ok) setItems(before);
  };

  const applyTemplate = async () => {
    setTemplateBusy(true);
    await persist(
      enabled,
      BASE_EVALUATION_TEMPLATE.map((t) => ({ key: newKey(), label: t.label, scaleMax: t.scaleMax })),
    );
    setTemplateBusy(false);
  };

  const remove = async (item: Item) => {
    await persist(
      enabled,
      itemsRef.current.filter((i) => i.key !== item.key),
    );
  };

  const openPanel = (item: Item | null) => {
    setEditKey(item?.key ?? null);
    setDName(item?.label ?? "");
    setDScale(item?.scaleMax ?? DEFAULT_EVALUATION_SCALE);
    setPanelSaving(false);
    setPanelSeq((n) => n + 1);
    setPanelOpen(true);
  };

  const editing = editKey ? items.find((i) => i.key === editKey) ?? null : null;
  const name = dName.trim();
  const canSave =
    name.length > 0 &&
    (editing
      ? name !== editing.label || dScale !== editing.scaleMax
      : items.length < MAX_EVALUATION_ITEMS);

  const savePanel = async () => {
    if (!canSave || busy) return;
    const current = itemsRef.current;
    const next = editing
      ? current.map((i) => (i.key === editing.key ? { ...i, label: name, scaleMax: dScale } : i))
      : [...current, { key: newKey(), label: name, scaleMax: dScale }];
    setPanelSaving(true);
    const ok = await persist(enabled, next);
    setPanelSaving(false);
    if (ok) setPanelOpen(false);
  };

  const full = items.length >= MAX_EVALUATION_ITEMS;

  if (loading) {
    return (
      <div aria-busy className="mt-2">
        <div className="flex items-start justify-between gap-6 border-b border-[#ebebeb] py-6">
          <div className="flex-1">
            <SkBar w={88} h={14} />
            <SkBar w={360} h={12} className="mt-2 max-w-full" />
          </div>
          <SkBar w={44} h={26} />
        </div>
        <div className="mt-12">
          <SkBar w={64} h={20} />
          <SkBar w={180} h={12} className="mt-2" />
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="flex items-center gap-4 border-b border-[#ebebeb] py-4">
              <div className="w-5" />
              <div className="flex-1">
                <SkBar w={200} h={14} />
                <SkBar w={72} h={12} className="mt-1.5" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className={cn("mt-2", FADE)} data-testid="evaluation-pane">
      <SettingRow
        testId="evaluation-enabled-row"
        title="Pagellino"
        sub={
          enabled
            ? "A fine guida l'istruttore valuta le voci che la guida ha toccato."
            : "Spento: gli istruttori non valutano le guide. Le valutazioni già salvate restano leggibili."
        }
        right={<InlineToggle checked={enabled} size="lg" onChange={() => void toggle()} />}
      />

      <section className="mt-12">
        <SectionHead
          title="Voci"
          sub={items.length > 1 ? "Trascina per cambiare l'ordine." : undefined}
          action={
            <AddButton testId="evaluation-add-item" disabled={full} onClick={() => openPanel(null)}>
              Aggiungi voce
            </AddButton>
          }
        />
        {items.length === 0 ? (
          <div className="flex items-center gap-4 border-b border-[#ebebeb] py-5">
            <p className="min-w-0 flex-1 text-[14px] leading-5 text-[#6a6a6a]">
              Nessuna voce: gli istruttori danno solo le stelle complessive.
            </p>
            <RowLink onClick={() => void applyTemplate()} busy={templateBusy} disabled={busy}>
              Usa il modello base
            </RowLink>
          </div>
        ) : (
          <Reorder.Group axis="y" values={items} onReorder={setItems} className="flex list-none flex-col">
            {items.map((item) => (
              <ItemRow
                key={item.key}
                item={item}
                locked={busy}
                onEdit={() => openPanel(item)}
                onDragEnd={() => void saveOrder()}
                onMenu={(anchor) => {
                  const same = menuOpen && menuFor?.key === item.key;
                  menuAnchor.current = anchor;
                  setMenuFor(item);
                  setMenuOpen(!same);
                }}
              />
            ))}
          </Reorder.Group>
        )}
        {full ? (
          <p className="mt-3 text-[14px] leading-5 text-[#6a6a6a]">Al massimo {MAX_EVALUATION_ITEMS} voci.</p>
        ) : null}
      </section>

      <Menu open={menuOpen} onClose={() => setMenuOpen(false)} anchor={menuAnchor}>
        <MenuItem
          onClick={() => {
            setMenuOpen(false);
            if (menuFor && !busy) void remove(menuFor);
          }}
        >
          Elimina voce
        </MenuItem>
      </Menu>

      <SettingsSidePanel
        open={panelOpen}
        onClose={() => setPanelOpen(false)}
        contentKey={`voce-${panelSeq}`}
        footer={
          <Btn
            variant="primary"
            size="lg"
            block
            loading={panelSaving}
            disabled={!canSave || (busy && !panelSaving)}
            onClick={() => void savePanel()}
            data-testid="evaluation-panel-save"
          >
            Salva
          </Btn>
        }
      >
        <div data-testid="evaluation-panel">
          <div className="mb-6">
            <PanelTitle title={editing?.label ?? "Nuova voce"} />
          </div>
          <FloatingField
            label="Nome"
            value={dName}
            onChange={setDName}
            placeholder="Es. Controllo del veicolo"
            maxLength={MAX_EVALUATION_LABEL_LENGTH}
            onEnter={() => void savePanel()}
            testId="evaluation-panel-name"
          />
          <div className="mb-2.5 mt-6 text-[14px] font-semibold text-[#222222]">Stelline</div>
          <SegmentedControl<"3" | "5">
            fluid
            value={String(dScale) as "3" | "5"}
            onChange={(v) => setDScale(v === "3" ? 3 : 5)}
            options={[
              { value: "3", label: "3" },
              { value: "5", label: "5" },
            ]}
          />
          <div className="mb-2.5 mt-8 text-[14px] font-semibold text-[#222222]">Come la vede l&apos;istruttore</div>
          <div className="flex items-center justify-between gap-4 border-y border-[#ebebeb] py-4">
            <span className={cn("min-w-0 truncate text-[16px]", name ? "text-[#222222]" : "text-[#b0b0b0]")}>
              {name || "Nome della voce"}
            </span>
            <EmptyStars total={dScale} />
          </div>
        </div>
      </SettingsSidePanel>
    </div>
  );
}
