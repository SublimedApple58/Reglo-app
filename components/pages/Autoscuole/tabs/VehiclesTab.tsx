"use client";

/* eslint-disable @next/next/no-img-element */
import { AnimatePresence, motion } from "motion/react";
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
import { isMotoLicenseCategory } from "@/lib/autoscuole/license";
import { roadCarImages } from "@/lib/autoscuole/road/symbols";
import { nearestCarColor } from "@/lib/autoscuole/road/car-colors";
import { IcoChevL, IcoChevR, IcoPlus, PrimaryButton, weekSummary } from "@/components/pages/Autoscuole/instructors-v2/shared";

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
  color?: string | null;
};
type VehicleWeeklyAvailability = {
  daysOfWeek: number[];
  startMinutes: number;
  endMinutes: number;
  ranges?: Array<{ startMinutes: number; endMinutes: number }>;
  rangesByDay?: Record<string, Array<{ startMinutes: number; endMinutes: number }>>;
};
type AvailabilityRange = { start: Date; end: Date };

export type VehiclesTabProps = {
  vehicles: VehicleDetail[];
  /** Nomi per la colonna «Uso» (Esclusivo · Marco Bianchi). */
  instructors: Array<{ id: string; name: string; color?: string | null }>;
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

const LIST_COLS = "md:grid-cols-[1.4fr_.75fr_1.15fr_1.2fr_24px]";

/** Miniatura: l'auto 3D di Reglo Road del colore del veicolo, la moto a linea. */
function VehicleThumb({ vehicle, big, tint }: { vehicle: VehicleDetail; big?: boolean; tint?: string | null }) {
  const moto = isMotoLicenseCategory(vehicle.licenseCategory);
  return (
    <span
      className={cn(
        "grid shrink-0 place-items-center overflow-hidden bg-[#f7f7f7]",
        big ? "h-[84px] w-[112px] rounded-[var(--radius)]" : "h-12 w-16 rounded-[10px]",
      )}
    >
      {moto ? (
        <svg width={big ? 44 : 28} height={big ? 44 : 28} viewBox="0 0 24 24" fill="none" stroke="#222222" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <circle cx="5.5" cy="17" r="3" />
          <circle cx="18.5" cy="17" r="3" />
          <path d="M5.5 17 9 10h5l4.5 7M14 10l-1.5-3H10M9 10l3 7" />
        </svg>
      ) : (
        <img src={roadCarImages(vehicle.color ?? nearestCarColor(tint)).threeQuarter} alt="" className={big ? "w-[104px]" : "w-[60px]"} />
      )}
    </span>
  );
}

const transmissionLabel = (t: string) => TRANSMISSION_LABELS[t as Transmission] ?? t;

export default function VehiclesTab({
  vehicles,
  instructors,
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

  const nameOf = (id: string) => instructors.find((i) => i.id === id)?.name ?? "";
  // Senza colore proprio l'auto prende la tinta del suo istruttore, come su Reglo Road.
  const tintOf = (v: VehicleDetail) => instructors.find((i) => i.id === v.assignedInstructorId)?.color ?? null;
  const usageText = (v: VehicleDetail) =>
    v.assignedInstructorId
      ? `Esclusivo · ${nameOf(v.assignedInstructorId) || "istruttore"}`
      : v.poolInstructorIds.length
        ? `Pool · ${v.poolInstructorIds.length} ${v.poolInstructorIds.length === 1 ? "istruttore" : "istruttori"}`
        : "Aperto";
  const hoursText = (v: VehicleDetail): { text: string; strong: boolean } => {
    if (v.status === "inactive") return { text: "Disattivato", strong: true };
    if (v.status === "maintenance") return { text: "In manutenzione", strong: true };
    if (v.assignedInstructorId && v.followsInstructorAvailability) return { text: "Segue l'istruttore", strong: false };
    const w = weekSummary(vehicleWeeklyAvailability[v.id] ?? null);
    return w ? { text: w, strong: false } : { text: "Orari da impostare", strong: true };
  };

  const detailVehicle = detailView ? vehicles.find((v) => v.id === detailView.vehicleId) ?? null : null;
  const TABS = [
    { key: "disp" as const, label: "Disponibilità" },
    { key: "dettagli" as const, label: "Dettagli" },
  ];

  const toggleRow = (title: string, description: string, checked: boolean, onToggle: () => void) => (
    <div className="flex items-start justify-between gap-6 border-b border-[#ebebeb] py-6">
      <div className="min-w-0">
        <div className="text-[16px] leading-5 text-[#222222]">{title}</div>
        <div className="mt-1 text-[14px] leading-[18px] text-[#6a6a6a]">{description}</div>
      </div>
      <InlineToggle checked={checked} onChange={onToggle} size="lg" />
    </div>
  );

  return (
    <div>
      {/* Lista: resta montata sotto il dettaglio (ritorno immediato). */}
      <div className={detailVehicle ? "hidden" : undefined}>
        <div className="mb-8 flex items-center justify-between gap-4">
          <h2 className="text-[32px] font-semibold leading-9 tracking-[-0.6px] text-[#222222]">Veicoli</h2>
          {vehiclesEnabled ? (
            <PrimaryButton onClick={openCreateVehicle} testId="add-vehicle">
              <IcoPlus size={16} />
              Aggiungi veicolo
            </PrimaryButton>
          ) : null}
        </div>

        {vehiclesEnabled ? (
          <div className="mb-12">
            <div className={cn("hidden h-11 items-center border-b border-[#ebebeb] text-[14px] text-[#6a6a6a] md:grid", LIST_COLS)}>
              <span>Veicolo</span>
              <span>Patente</span>
              <span>Uso</span>
              <span>Orari</span>
              <span />
            </div>
            {vehicles.map((vehicle) => {
              const hours = hoursText(vehicle);
              return (
                <button
                  type="button"
                  key={vehicle.id}
                  data-testid="vehicle-card"
                  onClick={() => openDetail(vehicle, "disp")}
                  className={cn(
                    "grid min-h-[76px] w-full cursor-pointer grid-cols-[1fr_24px] items-center gap-x-4 border-b border-[#ebebeb] py-3 text-left transition-colors duration-150 hover:bg-[#f7f7f7]",
                    LIST_COLS,
                  )}
                >
                  <div className={cn("flex min-w-0 items-center gap-4", vehicle.status === "inactive" && "opacity-50")}>
                    <VehicleThumb vehicle={vehicle} tint={tintOf(vehicle)} />
                    <div className="min-w-0">
                      <div className="truncate text-[16px] font-medium leading-5 text-[#222222]">{vehicle.name}</div>
                      <div className="mt-0.5 truncate text-[14px] leading-[18px] tabular-nums text-[#6a6a6a]">
                        <span className="hidden md:inline">{vehicle.plate ?? ""}</span>
                        <span className="md:hidden">
                          {[vehicle.plate, `${vehicle.licenseCategory} · ${transmissionLabel(vehicle.transmission)}`, hours.text].filter(Boolean).join(" · ")}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="hidden min-w-0 pr-4 text-[14px] leading-5 text-[#6a6a6a] md:block">
                    {vehicle.licenseCategory} · {transmissionLabel(vehicle.transmission)}
                  </div>
                  <div className="hidden min-w-0 truncate pr-4 text-[14px] leading-5 text-[#6a6a6a] md:block">{usageText(vehicle)}</div>
                  <div className={cn("hidden min-w-0 truncate whitespace-nowrap pr-2 text-[14px] leading-5 tabular-nums md:block", hours.strong ? "font-semibold text-[#222222]" : "text-[#6a6a6a]")}>
                    {hours.text}
                  </div>
                  <span className="justify-self-end text-[#222222]">
                    <IcoChevR size={20} />
                  </span>
                </button>
              );
            })}
            {!vehicles.length ? (
              <div className="border-b border-[#ebebeb] py-6">
                <div className="text-[16px] text-[#222222]">Nessun veicolo</div>
                <div className="mt-1 text-[14px] text-[#6a6a6a]">Aggiungi le auto e le moto dell&apos;autoscuola per assegnarle alle guide.</div>
              </div>
            ) : null}
          </div>
        ) : null}

        <section>
          {vehiclesEnabled ? <h3 className="mb-2 text-[22px] font-semibold leading-[26px] tracking-[-0.4px] text-[#222222]">Opzioni</h3> : null}
          {toggleRow(
            "Modulo veicoli",
            vehiclesEnabled ? "Le guide si assegnano a un veicolo. Spento, le guide non lo chiedono." : "Le guide non richiedono un veicolo.",
            vehiclesEnabled,
            () => updateVehicleSettings({ vehiclesEnabled: !vehiclesEnabled }),
          )}
          {vehiclesEnabled ? (
            <>
              {toggleRow(
                "Scelta libera del percorso patente",
                licensePathMode === "student_choice"
                  ? "Chi si registra dall'app sceglie la patente al primo accesso."
                  : "I nuovi allievi ricevono il percorso qui sotto; si cambia dalla scheda allievo.",
                licensePathMode === "student_choice",
                () =>
                  updateVehicleSettings({
                    licensePathMode: licensePathMode === "student_choice" ? "fixed_default" : "student_choice",
                  }),
              )}
              {/* Percorso patente di default — solo con la patente fissa (REG-424). */}
              <AnimatePresence initial={false}>
                {licensePathMode === "fixed_default" && (
                  <motion.div
                    key="license-default-card"
                    initial={{ height: 0, opacity: 0, overflow: "hidden" }}
                    animate={{ height: "auto", opacity: 1, transitionEnd: { overflow: "visible" } }}
                    exit={{ height: 0, opacity: 0, overflow: "hidden" }}
                    transition={{ duration: 0.24, ease: [0.2, 0, 0, 1] }}
                  >
                    <div className="border-b border-[#ebebeb] py-6">
                      <div className="text-[16px] leading-5 text-[#222222]">Percorso patente di default</div>
                      <div className="mt-1 text-[14px] leading-[18px] text-[#6a6a6a]">Per tutti i nuovi allievi, registrati da soli o aggiunti da voi.</div>
                      <div className="mt-4 grid gap-4 sm:grid-cols-2">
                        <div>
                          <div className="mb-2 text-[14px] text-[#222222]">Categoria</div>
                          <Select value={defaultLicenseCategory} onValueChange={(v) => updateVehicleSettings({ defaultLicenseCategory: v })}>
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
                          <Select value={defaultTransmission} onValueChange={(v) => updateVehicleSettings({ defaultTransmission: v })}>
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
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
              {toggleRow(
                "Auto al seguito per le guide moto",
                "Ogni guida moto prenota anche un'auto al seguito.",
                followCarMotoEnabled,
                () => updateVehicleSettings({ followCarMotoEnabled: !followCarMotoEnabled }),
              )}
            </>
          ) : null}
        </section>
      </div>

      {detailView && detailVehicle ? (
        <div data-testid="vehicle-detail">
          <button
            type="button"
            onClick={closeDetail}
            className="-ml-1 mb-6 inline-flex h-8 cursor-pointer select-none items-center gap-1.5 rounded-[8px] px-1 text-[14px] font-semibold text-[#222222] transition-colors hover:bg-[#f7f7f7]"
          >
            <IcoChevL size={16} />
            Veicoli
          </button>
          <div className="mb-8 flex items-center gap-6">
            <VehicleThumb vehicle={detailVehicle} big tint={tintOf(detailVehicle)} />
            <div className="min-w-0">
              <h2 className="truncate text-[32px] font-semibold leading-9 tracking-[-0.6px] text-[#222222]">{detailVehicle.name}</h2>
              <div className="mt-1.5 truncate text-[16px] tabular-nums text-[#6a6a6a]">
                {[detailVehicle.plate, detailVehicle.licenseCategory, transmissionLabel(detailVehicle.transmission)].filter(Boolean).join(" · ")}
              </div>
            </div>
          </div>
          <UnderlineTabs
            size="lg"
            className="mb-2 -mx-6 px-6 sm:mx-0 sm:px-0"
            items={TABS}
            value={detailView.tab}
            onChange={setDetailTab}
            ariaLabel={detailVehicle.name}
          />
          <div key={detailView.tab} className="animate-[settings-fade_200ms_ease-out]">
            {detailView.tab === "disp" ? <div className="pt-8">{availabilityEditor}</div> : detailsForm}
          </div>
        </div>
      ) : null}
    </div>
  );
}
