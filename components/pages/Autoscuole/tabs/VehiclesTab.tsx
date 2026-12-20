"use client";

import Image from "next/image";
import { AnimatePresence, motion } from "motion/react";
import { ChevronLeft, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { InlineToggle } from "@/components/ui/inline-toggle";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PROTO_SELECT_TRIGGER } from "@/components/ui/proto-styles";
import { LicenseCategorySelectItems } from "../LicenseCategorySelectItems";
import {
  LICENSE_CATEGORIES,
  LICENSE_CATEGORY_LABELS,
  TRANSMISSIONS,
  TRANSMISSION_LABELS,
  type Transmission,
} from "@/lib/autoscuole/license";
import { UnderlineTabs } from "@/components/ui/underline-tabs";

type VehicleDetail = {
  id: string;
  name: string;
  plate: string | null;
  status: string;
  assignedInstructorId: string | null;
  poolInstructorIds: string[];
  followsInstructorAvailability: boolean;
  licenseCategory: string;
  transmission: string;
};
type VehicleWeeklyAvailability = { daysOfWeek: number[]; startMinutes: number; endMinutes: number; ranges?: Array<{ startMinutes: number; endMinutes: number }> };
type AvailabilityRange = { start: Date; end: Date };

export type VehiclesTabProps = {
  vehicles: VehicleDetail[];
  vehicleWeeklyAvailability: Record<string, VehicleWeeklyAvailability>;
  vehicleAvailability: Record<string, AvailabilityRange[]>;
  loading: boolean;
  vehiclesEnabled: boolean;
  defaultLicenseCategory: string;
  defaultTransmission: string;
  /** REG-424 — "student_choice" (default): l'allievo self-registered sceglie il
   *  percorso al primo accesso (gate mobile). "fixed_default": il default sotto
   *  viene assegnato d'ufficio, niente scelta per l'allievo. */
  licensePathMode: "fixed_default" | "student_choice";
  followCarMotoEnabled: boolean;
  /** Auto-save: applica e persiste subito il campo modificato. */
  updateVehicleSettings: (patch: {
    vehiclesEnabled?: boolean;
    defaultLicenseCategory?: string;
    defaultTransmission?: string;
    licensePathMode?: "fixed_default" | "student_choice";
    followCarMotoEnabled?: boolean;
  }) => void;
  openCreateVehicle: () => void;
  /** Dettaglio veicolo inline (proto veic-detail-view): stato e azioni. */
  detailView: { vehicleId: string; tab: "disp" | "dettagli" } | null;
  openDetail: (vehicle: VehicleDetail, tab: "disp" | "dettagli") => void;
  closeDetail: () => void;
  setDetailTab: (tab: "disp" | "dettagli") => void;
  /** Contenuti dei tab, costruiti dalla pagina (dove vive lo stato). */
  detailsForm: React.ReactNode;
  availabilityEditor: React.ReactNode;
};

const pad = (value: number) => value.toString().padStart(2, "0");
const formatMinutes = (totalMinutes: number) =>
  `${pad(Math.floor(totalMinutes / 60))}:${pad(totalMinutes % 60)}`;

/** Sottotitolo riga veicolo dal proto: "HA996EF · B · Manuale · 00:00–23:30". */
function vehicleSubtitle(vehicle: VehicleDetail, wa: VehicleWeeklyAvailability | null) {
  const parts: string[] = [];
  if (vehicle.plate) parts.push(vehicle.plate);
  parts.push(vehicle.licenseCategory);
  parts.push(TRANSMISSION_LABELS[vehicle.transmission as Transmission] ?? vehicle.transmission);
  if (wa) parts.push(`${formatMinutes(wa.startMinutes)}–${formatMinutes(wa.endMinutes)}`);
  if (vehicle.assignedInstructorId) parts.push("Esclusivo");
  else if (vehicle.poolInstructorIds.length) parts.push(`Pool · ${vehicle.poolInstructorIds.length}`);
  if (vehicle.status === "maintenance") parts.push("In manutenzione");
  if (vehicle.status === "inactive") parts.push("Inattivo");
  return parts.join(" · ");
}

/** Link azione stile "Gestisci" del proto (underline che si ispessisce). */
const MANAGE_LINK =
  "shrink-0 cursor-pointer whitespace-nowrap text-[14px] font-medium text-foreground underline underline-offset-2 decoration-1 transition-all group-hover:decoration-2 hover:decoration-2";

/**
 * Pane Veicoli dal proto (config-tab-veicoli): riga flat "Modulo veicoli" con
 * toggle, card "Percorso patente di default", riga flat "Auto al seguito",
 * lista veicoli a righe flat con link Gestisci/Disponibilità e riga "Nuovo
 * veicolo" con illustrazione. Le azioni aprono i dialog esistenti.
 */
export default function VehiclesTab({
  vehicles,
  vehicleWeeklyAvailability,
  vehiclesEnabled,
  defaultLicenseCategory,
  defaultTransmission,
  licensePathMode,
  followCarMotoEnabled,
  updateVehicleSettings,
  openCreateVehicle,
  detailView,
  openDetail,
  closeDetail,
  setDetailTab,
  detailsForm,
  availabilityEditor,
}: VehiclesTabProps) {
  // ── Vista DETTAGLIO inline (proto veic-detail-view) ──
  const detailVehicle = detailView
    ? vehicles.find((v) => v.id === detailView.vehicleId) ?? null
    : null;
  if (detailView && detailVehicle) {
    const TABS = [
      { key: "disp" as const, label: "Disponibilità" },
      { key: "dettagli" as const, label: "Dettagli" },
    ];
    return (
      <div>
        <button
          type="button"
          onClick={closeDetail}
          className="mb-3.5 inline-flex cursor-pointer select-none items-center gap-1.5 text-[14px] text-[#6a6a6a] transition-colors hover:text-[#222222]"
        >
          <ChevronLeft className="size-4" strokeWidth={1.8} />
          Veicoli
        </button>
        <div className="text-2xl font-semibold tracking-[-0.3px] text-[#222222]">{detailVehicle.name}</div>
        <UnderlineTabs
          className="mb-6 mt-5 -mx-6 px-6 sm:mx-0 sm:px-0"
          items={TABS}
          value={detailView.tab}
          onChange={setDetailTab}
          ariaLabel={detailVehicle.name}
        />
        <div className="max-w-[640px]">
          {detailView.tab === "disp" ? availabilityEditor : detailsForm}
        </div>
      </div>
    );
  }

  return (
    <div>
      {/* ── Modulo veicoli (riga flat dal proto) ── */}
      <div className="flex items-center justify-between gap-4 border-b border-[#ebebeb] py-[18px]">
        <div className="min-w-0">
          <div className="text-base text-foreground">Modulo veicoli</div>
          <div className="mt-1 text-[14px] leading-normal text-[#6a6a6a]">
            {vehiclesEnabled
              ? "I veicoli si assegnano alle guide."
              : "Le guide non richiedono un veicolo."}
          </div>
        </div>
        <InlineToggle
          checked={vehiclesEnabled}
          onChange={() => updateVehicleSettings({ vehiclesEnabled: !vehiclesEnabled })}
          size="lg"
        />
      </div>

      {vehiclesEnabled && (
        <>
          {/* ── Assegnazione percorso patente (REG-424) ── */}
          <div className="flex items-center justify-between gap-4 border-b border-[#ebebeb] py-[18px]">
            <div className="min-w-0">
              <div className="text-base text-foreground">Scelta libera del percorso patente</div>
              <div className="mt-1 text-[14px] leading-normal text-[#6a6a6a]">
                {licensePathMode === "student_choice"
                  ? "Chi si registra dall'app sceglie la patente al primo accesso."
                  : "I nuovi allievi ricevono il percorso qui sotto; si cambia dalla scheda allievo."}
              </div>
            </div>
            <InlineToggle
              checked={licensePathMode === "student_choice"}
              onChange={() =>
                updateVehicleSettings({
                  licensePathMode:
                    licensePathMode === "student_choice" ? "fixed_default" : "student_choice",
                })
              }
              size="lg"
            />
          </div>

          {/* ── Percorso patente di default — visibile SOLO in "patente fissa"
               (REG-424). Collapse animato height+opacity al cambio toggle. ── */}
          <AnimatePresence initial={false}>
            {licensePathMode === "fixed_default" && (
              <motion.div
                key="license-default-card"
                initial={{ height: 0, opacity: 0, overflow: "hidden" }}
                animate={{ height: "auto", opacity: 1, transitionEnd: { overflow: "visible" } }}
                exit={{ height: 0, opacity: 0, overflow: "hidden" }}
                transition={{ duration: 0.24, ease: [0.25, 0.1, 0.25, 1] }}
              >
                <div className="border-b border-[#ebebeb] py-[18px]">
                  <div className="text-base text-foreground">Percorso patente di default</div>
                  <div className="mt-1 text-[14px] text-[#6a6a6a]">
                    Per tutti i nuovi allievi, registrati da soli o aggiunti da voi.
                  </div>
                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    <div>
                      <div className="mb-2 text-[14px] text-[#222222]">Categoria</div>
                      <Select
                        value={defaultLicenseCategory}
                        onValueChange={(v) => updateVehicleSettings({ defaultLicenseCategory: v })}
                      >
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
                      <Select
                        value={defaultTransmission}
                        onValueChange={(v) => updateVehicleSettings({ defaultTransmission: v })}
                      >
                        <SelectTrigger className={PROTO_SELECT_TRIGGER}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {TRANSMISSIONS.map((t) => (
                            <SelectItem key={t} value={t}>{TRANSMISSION_LABELS[t]}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* ── Auto al seguito (riga flat dal proto) ── */}
          <div className="flex items-center justify-between gap-4 border-b border-[#ebebeb] py-[18px]">
            <div className="min-w-0">
              <div className="text-base text-foreground">Auto al seguito (moto)</div>
              <div className="mt-1 text-[14px] leading-normal text-[#6a6a6a]">
                Ogni guida moto prenota anche un&apos;auto al seguito.
              </div>
            </div>
            <InlineToggle
              checked={followCarMotoEnabled}
              onChange={() => updateVehicleSettings({ followCarMotoEnabled: !followCarMotoEnabled })}
              size="lg"
            />
          </div>

          {/* ── Lista veicoli (righe flat dal proto) ── */}
          <div>
            {vehicles.map((vehicle) => {
              const wa = vehicleWeeklyAvailability[vehicle.id] ?? null;
              return (
                // UI v2: riga intera cliccabile, «Gestisci» resta come indicazione.
                <button
                  type="button"
                  key={vehicle.id}
                  data-testid="vehicle-card"
                  onClick={() => openDetail(vehicle, "disp")}
                  className="group flex w-full cursor-pointer items-start justify-between gap-4 border-b border-[#ebebeb] py-[18px] text-left"
                >
                  <div className={vehicle.status === "inactive" ? "min-w-0 opacity-50" : "min-w-0"}>
                    <div className="truncate text-base text-foreground">{vehicle.name}</div>
                    <div className="mt-1 text-[14px] leading-normal text-[#6a6a6a]">
                      {vehicleSubtitle(vehicle, wa)}
                    </div>
                  </div>
                  <span className={cn(MANAGE_LINK, "pt-0.5")}>Gestisci</span>
                </button>
              );
            })}

            {/* Riga "Nuovo veicolo" con illustrazione (dal proto) */}
            <button
              type="button"
              onClick={openCreateVehicle}
              className="flex cursor-pointer items-center gap-3 py-[18px] text-[#222222] transition-opacity hover:opacity-75"
            >
              <span className="relative size-[46px] shrink-0">
                <Image
                  src="/images/road/cars/auto-34-rosso.png"
                  alt=""
                  width={46}
                  height={46}
                  className="block size-[46px] object-contain"
                />
                <span className="absolute -bottom-0.5 -right-0.5 flex size-5 items-center justify-center rounded-full border-2 border-white bg-[#222222]">
                  <Plus className="size-2.5 text-white" strokeWidth={2.6} />
                </span>
              </span>
              <span className="text-base">Nuovo veicolo</span>
            </button>
          </div>
        </>
      )}
    </div>
  );
}
