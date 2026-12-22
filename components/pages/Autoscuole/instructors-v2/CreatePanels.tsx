"use client";

/* eslint-disable @next/next/no-img-element */
import * as React from "react";
import { createPortal } from "react-dom";
import { useAtomValue } from "jotai";
import { companyAtom } from "@/atoms/company.store";
import { Btn, SidePanel } from "@/components/agenda-v3/kit";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select, SelectContent, SelectTrigger, SelectValue } from "@/components/ui/select";
import { LicenseCategorySelectItems } from "@/components/pages/Autoscuole/LicenseCategorySelectItems";
import type { useFeedbackToast } from "@/components/ui/feedback-toast";
import { createCompanyUser } from "@/lib/actions/user.actions";
import { createAutoscuolaVehicle, updateAutoscuolaVehicle } from "@/lib/actions/autoscuole.actions";
import { LICENSE_CATEGORIES, TRANSMISSIONS, TRANSMISSION_LABELS, isMotoLicenseCategory } from "@/lib/autoscuole/license";
import { CAR_COLORS, DEFAULT_CAR_COLOR, type CarColorKey } from "@/lib/autoscuole/road/car-colors";
import { roadCarImages } from "@/lib/autoscuole/road/symbols";
import { cn } from "@/lib/utils";
import { RowLink } from "./shared";

type Toast = ReturnType<typeof useFeedbackToast>;

/* ── Atomi: campi impilati come i moduli di Airbnb ───────────────────────── */

function Stack({ children }: { children: React.ReactNode }) {
  return (
    <div className="overflow-hidden rounded-[var(--radius)] border border-[#b0b0b0] [&>*+*]:border-t [&>*+*]:border-[#b0b0b0]">
      {children}
    </div>
  );
}

function StackInput({
  label,
  right,
  className,
  ...rest
}: React.InputHTMLAttributes<HTMLInputElement> & { label: string; right?: React.ReactNode }) {
  return (
    <label className="flex min-h-[56px] cursor-text items-center gap-3 bg-white px-3.5 py-2 focus-within:shadow-[inset_0_0_0_2px_#222222]">
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-[12px] leading-4 text-[#6a6a6a]">{label}</span>
        <input
          {...rest}
          className={cn(
            "w-full border-0 bg-transparent p-0 text-[16px] leading-6 text-[#222222] outline-none placeholder:text-[#b0b0b0]",
            className,
          )}
        />
      </span>
      {right}
    </label>
  );
}

function PanelTitle({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className="mb-6 pt-2">
      <div className="text-[26px] font-semibold leading-8 tracking-[-0.5px] text-[#222222]">{title}</div>
      {sub ? <p className="mt-1 text-[14px] leading-5 text-[#6a6a6a]">{sub}</p> : null}
    </div>
  );
}

function usePortalHost() {
  const [host, setHost] = React.useState<HTMLElement | null>(null);
  React.useEffect(() => setHost(document.body), []);
  return host;
}

/** Password leggibile e facile da dettare: niente caratteri che si confondono. */
function generatePassword() {
  const chars = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const buf = new Uint32Array(10);
  crypto.getRandomValues(buf);
  return Array.from(buf, (n) => chars[n % chars.length]).join("");
}

/* ── Aggiungi istruttore ──────────────────────────────────────────────────── */

/**
 * Pannello laterale «Aggiungi istruttore» (piano 004 fase 7, tavola 08). Crea
 * subito l'account con email e password, come il vecchio dialog; Reglo non
 * manda email. A creazione riuscita `onCreated` apre la scheda.
 */
export function CreateInstructorPanel({
  open,
  onClose,
  onCreated,
  toast,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: () => Promise<void> | void;
  toast: Toast;
}) {
  const host = usePortalHost();
  const company = useAtomValue(companyAtom);
  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [show, setShow] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setName("");
    setEmail("");
    setPassword("");
    setShow(false);
  }, [open]);

  const valid = name.trim().length > 0 && /\S+@\S+\.\S+/.test(email.trim()) && password.length >= 6;

  const save = async () => {
    if (!company?.id || !valid) return;
    setSaving(true);
    const res = await createCompanyUser({
      companyId: company.id,
      name: name.trim(),
      email: email.trim(),
      password,
      autoscuolaRole: "INSTRUCTOR",
    });
    if (!res.success) {
      setSaving(false);
      toast.error({ description: res.message ?? "Impossibile aggiungere l'istruttore." });
      return;
    }
    await onCreated();
    setSaving(false);
    toast.success({ description: `${name.trim()} è tra gli istruttori.` });
    onClose();
  };

  if (!host) return null;
  return createPortal(
    <SidePanel
      open={open}
      onClose={onClose}
      contentKey="create-instructor"
      top={72}
      footer={
        <Btn variant="primary" size="lg" block loading={saving} disabled={!valid} onClick={() => void save()}>
          Aggiungi istruttore
        </Btn>
      }
    >
      <div data-testid="create-instructor-panel">
        <PanelTitle title="Aggiungi istruttore" sub="Potrà entrare subito nell'app con email e password." />
        <Stack>
          <StackInput label="Nome e cognome" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
          <StackInput label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" />
          <StackInput
            label="Password"
            type={show ? "text" : "password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
            onKeyDown={(e) => e.key === "Enter" && void save()}
            className="tabular-nums"
            right={
              <button
                type="button"
                onClick={() => setShow((v) => !v)}
                className="shrink-0 cursor-pointer rounded-[8px] bg-[#f2f2f2] px-2.5 py-1 text-[13px] font-semibold text-[#222222] hover:bg-[#e8e8e8]"
              >
                {show ? "Nascondi" : "Mostra"}
              </button>
            }
          />
        </Stack>
        <div className="mt-4">
          <RowLink
            onClick={() => {
              setPassword(generatePassword());
              setShow(true);
            }}
          >
            Genera una password
          </RowLink>
        </div>
        <p className="mt-6 text-[14px] leading-5 text-[#6a6a6a]">
          Reglo non invia email: comunica tu email e password all&apos;istruttore. Le cambia quando vuole dal suo profilo.
        </p>
      </div>
    </SidePanel>,
    host,
  );
}

/* ── Aggiungi veicolo ─────────────────────────────────────────────────────── */

export type CreatedVehicle = NonNullable<Awaited<ReturnType<typeof createAutoscuolaVehicle>>["data"]> & {
  color?: string | null;
};

/**
 * Pannello laterale «Aggiungi veicolo» (tavola 09): l'auto del colore scelto in
 * alto, nome, targa, patente, cambio e, con Reglo Road, il colore. A creazione
 * riuscita `onCreated` apre la scheda del veicolo.
 */
export function CreateVehiclePanel({
  open,
  onClose,
  onCreated,
  defaultCategory,
  defaultTransmission,
  roadEnabled,
  toast,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (vehicle: CreatedVehicle) => void;
  defaultCategory: string;
  defaultTransmission: string;
  roadEnabled: boolean;
  toast: Toast;
}) {
  const host = usePortalHost();
  const [name, setName] = React.useState("");
  const [plate, setPlate] = React.useState("");
  const [category, setCategory] = React.useState(defaultCategory || "B");
  const [transmission, setTransmission] = React.useState<string>(defaultTransmission || "manual");
  const [color, setColor] = React.useState<CarColorKey>(DEFAULT_CAR_COLOR);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setName("");
    setPlate("");
    setCategory(defaultCategory || "B");
    setTransmission(defaultTransmission || "manual");
    setColor(DEFAULT_CAR_COLOR);
  }, [open, defaultCategory, defaultTransmission]);

  const moto = isMotoLicenseCategory(category);

  const save = async () => {
    const n = name.trim();
    if (!n) return;
    setSaving(true);
    const res = await createAutoscuolaVehicle({
      name: n,
      plate: plate.trim() || undefined,
      licenseCategory: category as (typeof LICENSE_CATEGORIES)[number],
      transmission: transmission as (typeof TRANSMISSIONS)[number],
    });
    if (!res.success || !res.data) {
      setSaving(false);
      toast.error({ description: res.message ?? "Impossibile creare il veicolo." });
      return;
    }
    let created: CreatedVehicle = res.data;
    if (roadEnabled && !moto) {
      const up = await updateAutoscuolaVehicle({ vehicleId: res.data.id, color });
      if (up.success && up.data) created = { ...created, color: up.data.color ?? color };
    }
    setSaving(false);
    toast.success({ description: `«${created.name}» aggiunto.` });
    onCreated(created);
    onClose();
  };

  if (!host) return null;
  return createPortal(
    <SidePanel
      open={open}
      onClose={onClose}
      contentKey="create-vehicle"
      top={72}
      footer={
        <Btn variant="primary" size="lg" block loading={saving} disabled={!name.trim()} onClick={() => void save()}>
          Aggiungi veicolo
        </Btn>
      }
    >
      <div data-testid="create-vehicle-panel">
        <PanelTitle title="Aggiungi veicolo" />
        <div className="mb-6 grid h-[150px] place-items-center overflow-hidden rounded-[var(--radius)] bg-[#f7f7f7]">
          {moto ? (
            <svg width={64} height={64} viewBox="0 0 24 24" fill="none" stroke="#222222" strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <circle cx="5.5" cy="17" r="3" />
              <circle cx="18.5" cy="17" r="3" />
              <path d="M5.5 17 9 10h5l4.5 7M14 10l-1.5-3H10M9 10l3 7" />
            </svg>
          ) : (
            <img key={color} src={roadCarImages(color).threeQuarter} alt="" className="w-[170px] animate-[settings-fade_200ms_ease-out]" />
          )}
        </div>
        <Stack>
          <StackInput
            label="Nome"
            placeholder="Es. Fiat 500"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void save()}
            autoComplete="off"
          />
          <StackInput
            label="Targa (facoltativa)"
            placeholder="AB123CD"
            value={plate}
            onChange={(e) => setPlate(e.target.value.toUpperCase())}
            className="tabular-nums"
            autoComplete="off"
          />
          <Select value={category} onValueChange={setCategory}>
            <SelectTrigger className="h-auto min-h-[56px] w-full cursor-pointer rounded-none border-0 bg-white px-3.5 py-2 text-left shadow-none focus:shadow-[inset_0_0_0_2px_#222222] focus:ring-0 [&>svg]:size-5 [&>svg]:text-[#222222] [&>svg]:opacity-100">
              <span className="flex flex-col">
                <span className="text-[12px] leading-4 text-[#6a6a6a]">Patente</span>
                <span className="text-[16px] leading-6 text-[#222222]">
                  <SelectValue />
                </span>
              </span>
            </SelectTrigger>
            <SelectContent>
              <LicenseCategorySelectItems />
            </SelectContent>
          </Select>
        </Stack>
        <div className="mb-3 mt-6 text-[16px] leading-5 text-[#222222]">Cambio</div>
        <SegmentedControl
          fluid
          value={transmission}
          onChange={setTransmission}
          options={TRANSMISSIONS.map((t) => ({ value: t, label: TRANSMISSION_LABELS[t] }))}
        />
        {roadEnabled && !moto ? (
          <>
            <div className="mb-3 mt-6 text-[16px] leading-5 text-[#222222]">Colore su Reglo Road</div>
            <div className="grid grid-cols-5 gap-3" role="radiogroup" aria-label="Colore del veicolo">
              {CAR_COLORS.map((c) => {
                const on = c.key === color;
                return (
                  <button
                    key={c.key}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    aria-label={c.label}
                    title={c.label}
                    onClick={() => setColor(c.key)}
                    className={cn(
                      "mx-auto size-10 cursor-pointer rounded-full transition-shadow duration-200",
                      on ? "shadow-[0_0_0_2px_#fff,0_0_0_4px_#222222]" : "shadow-[inset_0_0_0_1px_rgba(0,0,0,0.12)]",
                    )}
                    style={{ background: c.hex }}
                  />
                );
              })}
            </div>
          </>
        ) : null}
      </div>
    </SidePanel>,
    host,
  );
}
