"use client";

import * as React from "react";
import { AnimatePresence, motion } from "motion/react";
import { Btn, Check, Choice, styles as kit } from "@/components/agenda-v3/kit";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { NameAvatar } from "@/components/ui/name-avatar";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PROTO_INPUT, PROTO_SELECT_TRIGGER } from "@/components/ui/proto-styles";
import { DatePickerInput } from "@/components/ui/date-picker";
import { LicenseCategorySelectItems } from "@/components/pages/Autoscuole/LicenseCategorySelectItems";
import { VehicleColorField } from "@/components/pages/Autoscuole/road/VehicleColorField";
import { TRANSMISSIONS, TRANSMISSION_LABELS, type Transmission } from "@/lib/autoscuole/license";
import { CAR_COLORS, isCarColorKey, type CarColorKey } from "@/lib/autoscuole/road/car-colors";
import { IcoChevR, RowLink } from "@/components/pages/Autoscuole/instructors-v2/shared";
import { cn } from "@/lib/utils";

export type VehicleLike = {
  id: string;
  name: string;
  plate: string | null;
  status: string;
  assignedInstructorId: string | null;
  poolInstructorIds: string[];
  followsInstructorAvailability: boolean;
  licenseCategory: string;
  transmission: string;
  color?: string | null;
  /** Piano 014: date (`@db.Date`), arrivano come Date o stringa ISO. */
  insuranceExpiresAt?: Date | string | null;
  revisionExpiresAt?: Date | string | null;
};

/** Date del DB (mezzanotte UTC) → `AAAA-MM-GG`. */
export const ymdOf = (v: Date | string | null | undefined) => {
  if (!v) return "";
  const d = typeof v === "string" ? new Date(v) : v;
  return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
};
const italianDay = (ymd: string) => (ymd ? ymd.split("-").reverse().join("/") : "");

export type VehiclePatch = {
  name?: string;
  plate?: string | null;
  licenseCategory?: string;
  transmission?: string;
  color?: CarColorKey | null;
  assignedInstructorId?: string | null;
  poolInstructorIds?: string[];
  followsInstructorAvailability?: boolean;
  status?: "active" | "maintenance";
  insuranceExpiresAt?: string | null;
  revisionExpiresAt?: string | null;
};

type Usage = "open" | "pool" | "exclusive";
type RowKey = "name" | "plate" | "license" | "color" | "usage" | "status" | "expiry";

const usageOf = (v: VehicleLike): Usage => (v.assignedInstructorId ? "exclusive" : v.poolInstructorIds.length ? "pool" : "open");
const firstName = (n: string) => n.trim().split(/\s+/)[0] ?? n;

/**
 * Scheda «Dettagli» del veicolo (tavola 6): righe che si aprono sul posto come
 * le Informazioni personali di Airbnb. Una riga alla volta: mentre una è
 * aperta le altre non si toccano; «Salva» scrive solo quella riga.
 * Stessi campi e stesse regole del modulo di prima (nome, targa, patente e
 * cambio, colore Road, Aperto/Pool/Esclusivo con «segue l'istruttore», stato,
 * disattiva/riattiva).
 */
export function VehicleDetails({
  vehicle,
  instructors,
  roadEnabled,
  save,
  onDeactivate,
  onReactivate,
}: {
  vehicle: VehicleLike;
  instructors: Array<{ id: string; name: string; status: string }>;
  roadEnabled: boolean;
  /** Scrive la patch; true se è andata. */
  save: (patch: VehiclePatch) => Promise<boolean>;
  onDeactivate: () => Promise<void>;
  onReactivate: () => Promise<void>;
}) {
  const [editing, setEditing] = React.useState<RowKey | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [busyState, setBusyState] = React.useState(false);
  const [confirmOff, setConfirmOff] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  // bozze
  const [name, setName] = React.useState(vehicle.name);
  const [plate, setPlate] = React.useState(vehicle.plate ?? "");
  const [category, setCategory] = React.useState(vehicle.licenseCategory);
  const [transmission, setTransmission] = React.useState(vehicle.transmission);
  const [color, setColor] = React.useState<CarColorKey | null>(isCarColorKey(vehicle.color) ? vehicle.color : null);
  const [usage, setUsage] = React.useState<Usage>(usageOf(vehicle));
  const [exclusiveId, setExclusiveId] = React.useState(vehicle.assignedInstructorId ?? "");
  const [pickOpen, setPickOpen] = React.useState(false);
  const [pool, setPool] = React.useState<string[]>(vehicle.poolInstructorIds);
  const [status, setStatus] = React.useState<"active" | "maintenance">(vehicle.status === "maintenance" ? "maintenance" : "active");
  const [insurance, setInsurance] = React.useState(ymdOf(vehicle.insuranceExpiresAt));
  const [revision, setRevision] = React.useState(ymdOf(vehicle.revisionExpiresAt));

  const active = instructors.filter((i) => i.status !== "inactive");
  const nameOf = (id: string | null | undefined) => instructors.find((i) => i.id === id)?.name ?? "";

  const reset = () => {
    setName(vehicle.name);
    setPlate(vehicle.plate ?? "");
    setCategory(vehicle.licenseCategory);
    setTransmission(vehicle.transmission);
    setColor(isCarColorKey(vehicle.color) ? vehicle.color : null);
    setUsage(usageOf(vehicle));
    setExclusiveId(vehicle.assignedInstructorId ?? "");
    setPickOpen(!vehicle.assignedInstructorId);
    setPool(vehicle.poolInstructorIds);
    setStatus(vehicle.status === "maintenance" ? "maintenance" : "active");
    setInsurance(ymdOf(vehicle.insuranceExpiresAt));
    setRevision(ymdOf(vehicle.revisionExpiresAt));
    setError(null);
  };

  const open = (k: RowKey) => {
    reset();
    setEditing(k);
  };
  const cancel = () => {
    setEditing(null);
    setError(null);
  };

  const submit = async () => {
    let patch: VehiclePatch | null = null;
    if (editing === "name") {
      if (!name.trim()) return setError("Inserisci il nome del veicolo.");
      patch = { name: name.trim() };
    } else if (editing === "plate") patch = { plate: plate.trim() || null };
    else if (editing === "license") patch = { licenseCategory: category, transmission };
    else if (editing === "color") patch = { color };
    else if (editing === "usage") {
      if (usage === "exclusive" && !exclusiveId) return setError("Scegli l'istruttore.");
      if (usage === "pool" && !pool.length) return setError("Scegli almeno un istruttore.");
      patch = {
        assignedInstructorId: usage === "exclusive" ? exclusiveId : null,
        poolInstructorIds: usage === "pool" ? pool : [],
        // «Orari dell'istruttore» si cambia in Disponibilità (piano 004, fase 7):
        // qui si tiene quello che c'è; un veicolo che diventa esclusivo lo segue.
        followsInstructorAvailability:
          usage === "exclusive" ? (vehicle.assignedInstructorId ? vehicle.followsInstructorAvailability : true) : false,
      };
    } else if (editing === "status") patch = { status };
    else if (editing === "expiry") patch = { insuranceExpiresAt: insurance || null, revisionExpiresAt: revision || null };
    if (!patch) return;
    setSaving(true);
    const ok = await save(patch);
    setSaving(false);
    if (ok) setEditing(null);
  };

  const insNow = ymdOf(vehicle.insuranceExpiresAt);
  const revNow = ymdOf(vehicle.revisionExpiresAt);
  const expiryValue =
    insNow || revNow
      ? [insNow ? `Assicurazione ${italianDay(insNow)}` : "Assicurazione da inserire", revNow ? `revisione ${italianDay(revNow)}` : "revisione da inserire"].join(" · ")
      : "Da inserire";

  const colorLabel = CAR_COLORS.find((c) => c.key === vehicle.color);
  const usageNow = usageOf(vehicle);
  const usageValue =
    usageNow === "exclusive"
      ? `Esclusivo: ${nameOf(vehicle.assignedInstructorId) || "un istruttore"}${vehicle.followsInstructorAvailability ? ", segue i suoi orari" : ""}`
      : usageNow === "pool"
        ? `Pool: ${vehicle.poolInstructorIds.map((id) => firstName(nameOf(id))).filter(Boolean).join(", ")}`
        : "Aperto: tutti gli istruttori possono usarlo";
  const usageHint: Record<Usage, string> = {
    open: "Aperto: tutti gli istruttori possono usarlo.",
    pool: "Pool: solo gli istruttori scelti possono usarlo.",
    exclusive: "Esclusivo: riservato a un istruttore, nascosto agli altri. Di base segue i suoi orari: si cambia in Disponibilità.",
  };

  const row = (k: RowKey, label: string, value: React.ReactNode, editor: React.ReactNode, hint?: string) => {
    const isOpen = editing === k;
    const dim = editing !== null && !isOpen;
    return (
      <div key={k} data-testid={`vehicle-row-${k}`} className="border-b border-[#ebebeb] py-6">
        <div className="flex items-start justify-between gap-6">
          <div className={cn("min-w-0 transition-opacity duration-200", dim && "opacity-40")}>
            <div className="text-[16px] leading-5 text-[#222222]">{label}</div>
            <div className="mt-1 text-[14px] leading-[18px] text-[#6a6a6a]">{isOpen ? hint ?? "" : value}</div>
          </div>
          {isOpen ? (
            <RowLink onClick={cancel} disabled={saving}>
              Annulla
            </RowLink>
          ) : (
            <RowLink onClick={() => open(k)} disabled={dim}>
              Modifica
            </RowLink>
          )}
        </div>
        <AnimatePresence initial={false}>
          {isOpen ? (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.22, ease: [0.2, 0, 0, 1] }}
              className="overflow-hidden"
            >
              <div className={cn(kit.layer, "pt-5")}>
                {editor}
                {error ? <p className="mt-3 text-[14px] text-[#c13515]">{error}</p> : null}
                <div className="mt-5">
                  <Btn variant="primary" loading={saving} onClick={() => void submit()} data-testid="vehicle-save" className="h-12 px-6 text-[16px]">
                    Salva
                  </Btn>
                </div>
              </div>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
    );
  };

  const usageEditor = (
    <div>
      <SegmentedControl
        fluid
        value={usage}
        onChange={(v) => {
          setUsage(v);
          setError(null);
          if (v === "exclusive") setPickOpen(!exclusiveId);
        }}
        options={(
          [
            ["open", "Aperto"],
            ["pool", "Pool"],
            ["exclusive", "Esclusivo"],
          ] as Array<[Usage, string]>
        ).map(([value, label]) => ({
          value,
          label: (
            <span data-testid={`vehicle-mode-${value}`} data-active={usage === value}>
              {label}
            </span>
          ),
        }))}
      />
      <div key={usage} className="mt-4 animate-[settings-fade_200ms_ease-out] border-t border-[#ebebeb]">
        {usage === "pool" ? (
          active.map((i) => (
            <Check
              key={i.id}
              checked={pool.includes(i.id)}
              onChange={(on) => setPool((p) => (on ? [...p, i.id] : p.filter((x) => x !== i.id)))}
              face={{ name: i.name }}
            >
              <span className="text-[16px]">{i.name}</span>
            </Check>
          ))
        ) : usage === "exclusive" ? (
          <>
            {pickOpen || !exclusiveId ? (
              <div data-testid="vehicle-exclusive-instructor">
                <Choice
                  value={exclusiveId || null}
                  onChange={(id) => {
                    setExclusiveId(id);
                    setPickOpen(false);
                  }}
                  options={active.map((i) => ({
                    value: i.id,
                    label: (
                      <span className="flex items-center gap-3 text-[16px]">
                        <NameAvatar name={i.name} instructorId={i.id} size={32} />
                        {i.name}
                      </span>
                    ),
                  }))}
                />
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setPickOpen(true)}
                className="flex h-14 w-full cursor-pointer items-center justify-between border-b border-[#ebebeb] text-left"
              >
                <span className="flex items-center gap-3 text-[16px] text-[#222222]">
                  <NameAvatar name={nameOf(exclusiveId)} instructorId={exclusiveId} size={32} />
                  {nameOf(exclusiveId)}
                </span>
                <span className="flex items-center gap-2 text-[14px] text-[#6a6a6a]">
                  Cambia
                  <IcoChevR size={16} />
                </span>
              </button>
            )}
          </>
        ) : null}
      </div>
    </div>
  );

  const inactive = vehicle.status === "inactive";

  return (
    <div data-testid="vehicle-details">
      {row(
        "name",
        "Nome",
        vehicle.name,
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="es. Fiat 500" className={PROTO_INPUT} autoFocus />,
      )}
      {row(
        "plate",
        "Targa",
        vehicle.plate || "Non inserita",
        <input value={plate} onChange={(e) => setPlate(e.target.value.toUpperCase())} placeholder="es. AB123CD" className={PROTO_INPUT} autoFocus />,
      )}
      {row(
        "expiry",
        "Scadenze",
        expiryValue,
        <div className="grid gap-3 sm:grid-cols-2" data-testid="vehicle-expiry">
          <div>
            <div className="mb-2 text-[14px] text-[#222222]">Assicurazione</div>
            <DatePickerInput value={insurance} onChange={setInsurance} placeholder="Scade il" />
          </div>
          <div>
            <div className="mb-2 text-[14px] text-[#222222]">Revisione</div>
            <DatePickerInput value={revision} onChange={setRevision} placeholder="Scade il" />
          </div>
        </div>,
        "Servono per le guide registrate sul Portale.",
      )}
      {row(
        "license",
        "Patente e cambio",
        `${vehicle.licenseCategory} · ${TRANSMISSION_LABELS[vehicle.transmission as Transmission] ?? vehicle.transmission}`,
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <div className="mb-2 text-[14px] text-[#222222]">Categoria</div>
            <Select value={category} onValueChange={setCategory}>
              <SelectTrigger className={PROTO_SELECT_TRIGGER}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <LicenseCategorySelectItems />
              </SelectContent>
            </Select>
          </div>
          <div>
            <div className="mb-2 text-[14px] text-[#222222]">Cambio</div>
            <Select value={transmission} onValueChange={setTransmission}>
              <SelectTrigger className={PROTO_SELECT_TRIGGER}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TRANSMISSIONS.map((t) => (
                  <SelectItem key={t} value={t}>
                    {TRANSMISSION_LABELS[t]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>,
      )}
      {roadEnabled
        ? row(
            "color",
            "Colore su Reglo Road",
            <span className="inline-flex items-center gap-2">
              {colorLabel ? <span className="inline-block size-4 rounded-full border border-black/10" style={{ background: colorLabel.hex }} /> : null}
              {colorLabel ? colorLabel.label : "Automatico: la tinta dell'istruttore della guida"}
            </span>,
            <div className="-mt-[22px]">
              <VehicleColorField value={color} onChange={setColor} labelClassName="sr-only" />
            </div>,
          )
        : null}
      {!inactive ? row("usage", "Chi lo usa", usageValue, usageEditor, usageHint[usage]) : null}
      {!inactive
        ? row(
            "status",
            "Stato",
            vehicle.status === "maintenance" ? "In manutenzione: niente prenotazioni nuove, le guide fissate restano" : "Attivo: si prenota normalmente",
            <SegmentedControl
              fluid
              value={status}
              onChange={setStatus}
              options={[
                { value: "active", label: "Attivo" },
                { value: "maintenance", label: "In manutenzione" },
              ]}
            />,
          )
        : null}
      <div className="flex items-start justify-between gap-6 py-6">
        {inactive ? (
          <>
            <div className="min-w-0">
              <div className="text-[16px] leading-5 text-[#222222]">Veicolo disattivato</div>
              <div className="mt-1 text-[14px] leading-[18px] text-[#6a6a6a]">Non si prenota. Riattivalo per usarlo di nuovo.</div>
            </div>
            <RowLink
              busy={busyState}
              onClick={async () => {
                setBusyState(true);
                await onReactivate();
                setBusyState(false);
              }}
            >
              Riattiva
            </RowLink>
          </>
        ) : confirmOff ? (
          <>
            <div className="min-w-0">
              <div className="text-[16px] leading-5 text-[#222222]">Disattivare «{vehicle.name}»?</div>
              <div className="mt-1 text-[14px] leading-[18px] text-[#6a6a6a]">Le guide future con questo veicolo vengono riprogrammate.</div>
            </div>
            <div className="flex shrink-0 items-center gap-6">
              <RowLink onClick={() => setConfirmOff(false)} disabled={busyState}>
                Annulla
              </RowLink>
              <RowLink
                busy={busyState}
                onClick={async () => {
                  setBusyState(true);
                  await onDeactivate();
                  setBusyState(false);
                  setConfirmOff(false);
                }}
              >
                Disattiva
              </RowLink>
            </div>
          </>
        ) : (
          <>
            <div className={cn("min-w-0 transition-opacity duration-200", editing && "opacity-40")}>
              <div className="text-[16px] leading-5 text-[#222222]">Disattiva il veicolo</div>
              <div className="mt-1 text-[14px] leading-[18px] text-[#6a6a6a]">Non si prenota più; le guide future vengono riprogrammate.</div>
            </div>
            <RowLink onClick={() => setConfirmOff(true)} disabled={editing !== null}>
              Disattiva
            </RowLink>
          </>
        )}
      </div>
    </div>
  );
}
