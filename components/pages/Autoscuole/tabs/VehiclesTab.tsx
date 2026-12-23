"use client";

/* eslint-disable @next/next/no-img-element */
import { rememberShape } from "@/lib/ui/shape-memory";
import { AnimatePresence, motion } from "motion/react";
import React from "react";
import { cn } from "@/lib/utils";
import { Toggle } from "@/components/ui/v2/toggle";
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
import { isMotoLicenseCategory } from "@/lib/autoscuole/license";
import { roadCarImages } from "@/lib/autoscuole/road/symbols";
import { nearestCarColor } from "@/lib/autoscuole/road/car-colors";
import { IcoPlus, PrimaryButton, weekSummary } from "@/components/pages/Autoscuole/instructors-v2/shared";
import { LineIcon } from "@/components/ui/line-icon";
import { ProfileDialog, TabsLayer, useAfterZoom, useCloseOnHistory } from "@/components/students-v2/dialog/ProfileDialog";
import d from "@/components/students-v2/dialog/dialog.module.css";
import { LeadCard, LeadRow } from "@/components/ui/v2";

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
  onReactivate: (vehicleId: string) => Promise<void>;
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
  /** Scheda del veicolo aperta nel dialog: stato e azioni. */
  detailView: { vehicleId: string; tab: "disp" | "dettagli" } | null;
  openDetail: (vehicle: VehicleDetail, tab: "disp" | "dettagli") => void;
  closeDetail: () => void;
  setDetailTab: (tab: "disp" | "dettagli") => void;
  /** Contenuti dei tab, costruiti dalla pagina (dove vive lo stato). */
  detailsForm: React.ReactNode;
  availabilityEditor: React.ReactNode;
};


/** Miniatura: l'auto 3D di Reglo Road del colore del veicolo, o la moto 3D. `big` = nella scheda. */
function VehicleThumb({ vehicle, big, tint }: { vehicle: VehicleDetail; big?: boolean; tint?: string | null }) {
  const moto = isMotoLicenseCategory(vehicle.licenseCategory);
  return (
    <span
      className={cn(
        "grid shrink-0 place-items-center overflow-hidden bg-[#f7f7f7]",
        big ? "h-[150px] w-[212px] rounded-card" : "h-12 w-16 rounded-[10px]",
      )}
    >
      {moto ? (
        <img src="/images/v2/3d/moto@3x.png" alt="" className={big ? "w-[124px]" : "w-[40px]"} />
      ) : (
        <img src={roadCarImages(vehicle.color ?? nearestCarColor(tint)).threeQuarter} alt="" className={big ? "w-[190px]" : "w-[60px]"} />
      )}
    </span>
  );
}

const transmissionLabel = (t: string) => TRANSMISSION_LABELS[t as Transmission] ?? t;

export default function VehiclesTab({
  onReactivate,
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
  const [reactivating, setReactivating] = React.useState(false);

  // Senza colore proprio l'auto prende la tinta del suo istruttore, come su Reglo Road.
  const tintOf = (v: VehicleDetail) => instructors.find((i) => i.id === v.assignedInstructorId)?.color ?? null;
  const usageText = (v: VehicleDetail) => {
    if (v.assignedInstructorId) return instructors.find((i) => i.id === v.assignedInstructorId)?.name ?? "Un istruttore";
    const n = v.poolInstructorIds.length;
    return n === 1 ? "1 istruttore" : n ? `${n} istruttori` : "Tutti gli istruttori";
  };
  const hoursText = (v: VehicleDetail): { text: string; strong: boolean } => {
    if (v.status === "inactive") return { text: "Disattivato", strong: true };
    if (v.status === "maintenance") return { text: "In manutenzione", strong: true };
    if (v.assignedInstructorId && v.followsInstructorAvailability) return { text: "Segue l'istruttore", strong: false };
    const w = weekSummary(vehicleWeeklyAvailability[v.id] ?? null);
    return w ? { text: w, strong: false } : { text: "Orari da impostare", strong: true };
  };

  const detailVehicle = detailView ? vehicles.find((v) => v.id === detailView.vehicleId) ?? null : null;
  // `detailView` resta finché la chiusura non è finita: la scheda non si svuota mentre torna alla riga
  const [closing, setClosing] = React.useState(false);
  const origin = React.useRef<HTMLElement | null>(null);
  const close = React.useCallback(() => setClosing(true), []);
  useCloseOnHistory(close);
  const exited = () => {
    origin.current = null;
    setClosing(false);
    closeDetail();
  };
  const pick = (v: VehicleDetail, tab: "disp" | "dettagli", row: HTMLElement | null) => {
    origin.current = row;
    setClosing(false);
    openDetail(v, tab);
  };
  // lo skeleton della prossima apertura avrà le stesse misure
  const off = vehicles.filter((v) => v.status !== "active");
  const hasLead = off.length === 1;
  React.useEffect(() => {
    if (vehicles.length) rememberShape("vehicles", { lead: hasLead, n: vehicles.length });
  }, [vehicles.length, hasLead]);
  const toggleRow = (title: string, description: string, checked: boolean, onToggle: () => void) => (
    <div className="flex items-start justify-between gap-6 border-b border-[#ebebeb] py-6">
      <div className="min-w-0">
        <div className="text-[16px] leading-5 text-[#222222]">{title}</div>
        <div className="mt-1 text-[14px] leading-[18px] text-[#6a6a6a]">{description}</div>
      </div>
      <Toggle checked={checked} onChange={onToggle} />
    </div>
  );

  const optionsSection = (
        <section>
          {vehiclesEnabled ? <h3 className="mb-2 text-[22px] font-semibold leading-[26px] tracking-[-0.4px] text-[#222222]">Opzioni</h3> : null}
          {toggleRow(
            "Modulo veicoli",
            "Le guide si assegnano a un veicolo.",
            vehiclesEnabled,
            () => updateVehicleSettings({ vehiclesEnabled: !vehiclesEnabled }),
          )}
          {vehiclesEnabled ? (
            <>
              {toggleRow(
                "Scelta libera del percorso patente",
                "Chi si registra dall'app sceglie la patente al primo accesso.",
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
  );

  return (
    <div>
      <div className="mb-6 flex items-center justify-between gap-4">
        <h2 className="min-w-0 text-[32px] font-semibold leading-9 tracking-[-0.6px] text-ink">Veicoli</h2>
        {vehiclesEnabled ? (
          <PrimaryButton onClick={openCreateVehicle} testId="add-vehicle">
            <IcoPlus size={16} />
            <span className="hidden sm:inline">Aggiungi veicolo</span>
            <span className="sm:hidden">Aggiungi</span>
          </PrimaryButton>
        ) : null}
      </div>

      {vehiclesEnabled ? (
        <div className="mb-14">
          {/* card solo per un'azione vera: riattivare l'unico mezzo fermo. Gli orari mancanti li dice la riga. */}
          {hasLead ? (
            <LeadRow className="mb-8">
              <LeadCard
                art="/images/v2/3d/barriera@3x.png"
                title={`${off[0].name} è fermo`}
                sub="Non entra nelle guide"
                cta={off[0].status === "maintenance" ? "Rimetti attivo" : "Riattiva"}
                ctaVariant="secondary"
                ctaLoading={reactivating}
                onCta={async () => {
                  setReactivating(true);
                  await onReactivate(off[0].id);
                  setReactivating(false);
                }}
                onClick={() => pick(off[0], "dettagli", null)}
              />
            </LeadRow>
          ) : null}
          {/* Righe come Allievi: foto, nome e una riga sotto; il resto sta nella scheda. */}
          {vehicles.map((vehicle) => {
            const hours = hoursText(vehicle);
            return (
              <button
                type="button"
                key={vehicle.id}
                data-testid="vehicle-card"
                onClick={(e) => pick(vehicle, "disp", e.currentTarget)}
                className="v2-row flex min-h-20 w-full items-center border-b border-[#ebebeb] py-3 text-left"
              >
                <span className={cn("flex min-w-0 flex-1 items-center gap-4", vehicle.status === "inactive" && "opacity-50")}>
                  <VehicleThumb vehicle={vehicle} tint={tintOf(vehicle)} />
                  <span className="min-w-0">
                    <span className="block truncate text-[16px] leading-5 text-ink">{vehicle.name}</span>
                    <span className="mt-0.5 block truncate text-[14px] leading-[18px] tabular-nums text-ink-2">
                      {/* lo stato urgente prende il posto della targa */}
                      {hours.strong ? <span className="text-ink">{hours.text}</span> : vehicle.plate}
                      {`${hours.strong || vehicle.plate ? " · " : ""}${vehicle.licenseCategory} · ${transmissionLabel(vehicle.transmission)}`}
                    </span>
                  </span>
                </span>
              </button>
            );
          })}
          {!vehicles.length ? (
            <div className="py-6">
              <div className="text-[16px] text-ink">Nessun veicolo</div>
              <div className="mt-1 text-[14px] text-ink-2">Aggiungi le auto e le moto dell&apos;autoscuola per assegnarle alle guide.</div>
            </div>
          ) : null}
        </div>
      ) : null}

      {optionsSection}

      {detailView && detailVehicle ? (
        <VehicleDialog
          key={detailVehicle.id}
          vehicle={detailVehicle}
          tint={tintOf(detailVehicle)}
          use={usageText(detailVehicle)}
          open={!closing}
          origin={origin.current}
          onClose={close}
          onExited={exited}
          tab={detailView.tab}
          setTab={setDetailTab}
          availability={availabilityEditor}
          details={detailsForm}
        />
      ) : null}
    </div>
  );
}

/** La scheda del veicolo: lo stesso grande dialog della scheda allievo. */
function VehicleDialog({
  vehicle: v,
  tint,
  use,
  open,
  origin,
  onClose,
  onExited,
  tab,
  setTab,
  availability,
  details,
}: {
  vehicle: VehicleDetail;
  tint: string | null;
  use: string;
  open: boolean;
  origin: HTMLElement | null;
  onClose: () => void;
  onExited: () => void;
  tab: "disp" | "dettagli";
  setTab: (tab: "disp" | "dettagli") => void;
  availability: React.ReactNode;
  details: React.ReactNode;
}) {
  const rest = useAfterZoom();
  const stopped = v.status === "maintenance" ? "In manutenzione" : v.status === "inactive" ? "Disattivato" : null;
  return (
    <ProfileDialog
      open={open}
      origin={origin}
      label={v.name}
      testId="vehicle-detail"
      onClose={onClose}
      onExited={onExited}
      aside={
        <>
          <div className={d.who}>
            <VehicleThumb vehicle={v} big tint={tint} />
            <div className={d.name}>{v.name}</div>
            <div className={d.meta}>{`${v.licenseCategory} · ${transmissionLabel(v.transmission)}`}</div>
          </div>
          <div className={cn(d.figures, d.figuresNone)} />
          <div className={d.facts}>
            {v.plate ? (
              <div className={d.fact}>
                <LineIcon name="license" size={22} />
                <span className="tabular-nums">{v.plate}</span>
              </div>
            ) : null}
            <div className={d.fact}>
              <LineIcon name="people" size={22} />
              <span>{use}</span>
            </div>
            {stopped ? (
              <div className={d.fact}>
                <LineIcon name="wrench" size={22} />
                <span>{stopped}</span>
              </div>
            ) : null}
          </div>
        </>
      }
    >
      <TabsLayer
        label={v.name}
        value={tab}
        onChange={setTab}
        tabs={[
          { key: "disp", label: "Disponibilità", content: rest || tab === "disp" ? availability : null },
          { key: "dettagli", label: "Dettagli", content: rest || tab === "dettagli" ? <div className="-mt-6">{details}</div> : null },
        ]}
      />
    </ProfileDialog>
  );
}
