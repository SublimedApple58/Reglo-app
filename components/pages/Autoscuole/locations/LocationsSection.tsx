"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";

import { Skeleton } from "@/components/ui/skeleton";
import { IcoDots, IcoPlus, Menu, MenuItem } from "@/components/agenda-v3/kit";
import { SettingRow } from "@/components/pages/Autoscuole/settings-v2/atoms";
import { IcoChevR, OutlineButton, RowLink, SectionHead } from "@/components/pages/Autoscuole/instructors-v2/shared";
import { getAutoscuolaSettings, updateAutoscuolaSettings } from "@/lib/actions/autoscuole-settings.actions";
import {
  locationsByLicenseEnabled,
  parseLicenseTransmissions,
} from "@/lib/autoscuole/location-for-license";
import { FadeIn } from "@/components/ui/fade-in";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { LocationPanel, type LocationFormValues, type LocationPanelState } from "./LocationPanel";
import { SedeCoverCard } from "./SedeCoverCard";
import { LocationAvailabilityCard, RowSwitch } from "./LocationAvailabilityCard";
import {
  readLocationAvailabilitySettings,
  type LocationAvailabilitySettings,
} from "@/lib/autoscuole/location-availability";
import { Button } from "@/components/ui/button";

type Location = {
  id: string;
  companyId: string;
  createdByUserId: string | null;
  name: string;
  address: string | null;
  latitude: string | number | null;
  longitude: string | number | null;
  placeId: string | null;
  isDefault: boolean;
  isPrecise: boolean;
  licenseCategories: string[];
  /** REG-725: cambio per patente, `{ B: "automatic" }` (assente = entrambi). */
  licenseTransmissions?: unknown;
  /** REG-639: copertina della sede (solo `isDefault`), URL pubblico R2. */
  coverPhotoUrl?: string | null;
  createdAt: string;
  updatedAt: string;
};

function toNumber(value: string | number | null | undefined): number | null {
  if (value == null) return null;
  if (typeof value === "number") return value;
  const n = Number.parseFloat(value);
  return Number.isFinite(n) ? n : null;
}

export function LocationsSection({ consortium = false }: { consortium?: boolean }) {
  const [locations, setLocations] = useState<Location[]>([]);
  const [loading, setLoading] = useState(true);
  // `null` = nessuno ha mai toccato l'interruttore: lo stato effettivo si
  // deduce dai luoghi, con la stessa funzione pura che usa il server.
  const [byLicenseStored, setByLicenseStored] = useState<boolean | null>(null);
  const [savingByLicense, setSavingByLicense] = useState(false);
  // REG-705: «Disponibilità per luogo» + pausa tra luoghi diversi.
  const [locationAvailability, setLocationAvailability] =
    useState<LocationAvailabilitySettings | null>(null);
  const [editing, setEditing] = useState<LocationPanelState | null>(null);
  // Menu dei tre puntini: uno solo, ancorato al bottone della riga toccata.
  const menuAnchor = useRef<HTMLElement | null>(null);
  // Il luogo resta dopo la chiusura: il menu sfuma senza cambiare voci.
  const [menuFor, setMenuFor] = useState<Location | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const toast = useFeedbackToast();

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/autoscuole/locations", { cache: "no-store" });
      const json = await res.json();
      if (!json.success) {
        toast.error({ description: json.message ?? "Errore nel caricamento." });
        return;
      }
      setLocations(json.data ?? []);
      const settings = await getAutoscuolaSettings();
      if (settings.success && settings.data) {
        setByLicenseStored(settings.data.locationsByLicense);
        // Stesso oggetto se i valori non cambiano: `load` dipende da `toast`, e
        // uno stato nuovo a ogni giro faceva ripartire il caricamento in loop.
        const next = readLocationAvailabilitySettings(settings.data);
        setLocationAvailability((prev) =>
          prev &&
          prev.availabilityByLocation === next.availabilityByLocation &&
          prev.locationChangeBufferEnabled === next.locationChangeBufferEnabled &&
          prev.locationChangeBufferMinutes === next.locationChangeBufferMinutes
            ? prev
            : next,
        );
      }
    } catch {
      toast.error({ description: "Errore di rete." });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const sede = locations.find((l) => l.isDefault) ?? null;
  const customs = locations.filter((l) => !l.isDefault);

  // Patente → nomi degli ALTRI luoghi che la fanno (REG-725), escluso quello in
  // modifica: la modale li nomina nella riga del cambio («Anche su …»).
  const otherPlaces = useMemo(() => {
    const map: Record<string, string[]> = {};
    for (const loc of locations) {
      if (editing?.initial?.id && loc.id === editing.initial.id) continue;
      for (const category of loc.licenseCategories ?? []) {
        (map[category] ??= []).push(loc.name);
      }
    }
    return map;
  }, [locations, editing]);

  // Interruttore «Luoghi diversi per tipo di patente». Spento, l'API restituisce
  // i luoghi con le categorie vuote: le patenti spariscono dalle righe e dal
  // pannello senza che nient'altro debba saperlo.
  const byLicense = locationsByLicenseEnabled(byLicenseStored, locations);

  const toggleByLicense = async () => {
    const next = !byLicense;
    setSavingByLicense(true);
    const previous = byLicenseStored;
    setByLicenseStored(next);
    try {
      const res = await updateAutoscuolaSettings({ locationsByLicense: next });
      if (!res.success) {
        setByLicenseStored(previous);
        toast.error({ description: res.message ?? "Impossibile salvare." });
        return;
      }
      // Rileggere i luoghi: accendendo tornano le patenti già assegnate,
      // spegnendo spariscono dalla vista (in database restano).
      await load();
      toast.success({
        description: next
          ? "Ora puoi assegnare i tipi di patente ai luoghi."
          : "Ogni luogo vale per tutte le patenti.",
      });
    } catch {
      setByLicenseStored(previous);
      toast.error({ description: "Errore di rete." });
    } finally {
      setSavingByLicense(false);
    }
  };

  // La registrazione crea SEMPRE una sede default automatica ("Sede {nome}",
  // senza indirizzo né posizione): per l'onboarding conta come NON configurata
  // finché il titolare non la salva dal dialog (qualsiasi salvataggio bumpa
  // updatedAt; la tolleranza 5s copre lo scarto create client/DB).
  const sedeConfigured =
    !!sede &&
    (sede.address != null ||
      sede.placeId != null ||
      sede.isPrecise ||
      new Date(sede.updatedAt).getTime() - new Date(sede.createdAt).getTime() > 5000);

  const handleCreate = async (values: LocationFormValues) => {
    const res = await fetch("/api/autoscuole/locations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(values),
    });
    const json = await res.json();
    if (!json.success) throw new Error(json.message ?? "Errore di salvataggio.");
    toast.success({ description: "Luogo creato." });
    await load();
  };

  const handleUpdate = async (id: string, values: LocationFormValues) => {
    const res = await fetch(`/api/autoscuole/locations/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(values),
    });
    const json = await res.json();
    if (!json.success) throw new Error(json.message ?? "Errore di salvataggio.");
    toast.success({ description: "Luogo aggiornato." });
    await load();
  };

  const handleUpdateDefault = async (values: LocationFormValues) => {
    const res = await fetch("/api/autoscuole/locations/default", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: values.name,
        isPrecise: values.isPrecise,
        address: values.address,
        latitude: values.latitude,
        longitude: values.longitude,
        placeId: values.placeId,
        licenseCategories: values.licenseCategories,
        licenseTransmissions: values.licenseTransmissions,
      }),
    });
    const json = await res.json();
    if (!json.success) throw new Error(json.message ?? "Errore di salvataggio.");
    toast.success({ description: "Sede aggiornata." });
    await load();
  };

  const handleDelete = async (id: string, name: string) => {
    if (!confirm(`Eliminare "${name}"? L'azione non è reversibile.`)) return;
    const res = await fetch(`/api/autoscuole/locations/${id}`, { method: "DELETE" });
    const json = await res.json();
    if (!json.success) {
      toast.error({ description: json.message ?? "Errore di eliminazione." });
      return;
    }
    toast.success({ description: "Luogo eliminato." });
    await load();
  };

  const startEditSede = () =>
    setEditing({
      mode: "default",
      initial: sede
        ? {
            id: sede.id,
            name: sede.name,
            isPrecise: sede.isPrecise,
            address: sede.address,
            latitude: toNumber(sede.latitude),
            longitude: toNumber(sede.longitude),
            placeId: sede.placeId,
            licenseCategories: sede.licenseCategories ?? [],
            licenseTransmissions: parseLicenseTransmissions(sede.licenseTransmissions),
          }
        : undefined,
    });

  /** Indirizzo se la posizione è precisa, altrimenti «Posizione generica». */
  const addressLabel = (loc: Location) =>
    loc.isPrecise && loc.address ? loc.address : "Posizione generica";

  /**
   * Patenti del luogo in una riga di testo (REG-409/725): «Patenti B solo
   * automatico · A1», «Nessuna patente». Solo con «Luoghi diversi per patente».
   */
  const licenseText = (loc: Location, prefix: boolean) => {
    const categories = loc.licenseCategories ?? [];
    if (categories.length === 0) return "Nessuna patente";
    const transmissions = parseLicenseTransmissions(loc.licenseTransmissions);
    const list = categories
      .map((c) =>
        transmissions[c] ? `${c} ${transmissions[c] === "automatic" ? "solo automatico" : "solo manuale"}` : c,
      )
      .join(" · ");
    return prefix ? `Patenti ${list}` : list;
  };

  const editInitial = (loc: Location) => ({
    id: loc.id,
    name: loc.name,
    isPrecise: loc.isPrecise,
    address: loc.address,
    latitude: toNumber(loc.latitude),
    longitude: toNumber(loc.longitude),
    placeId: loc.placeId,
    licenseCategories: loc.licenseCategories ?? [],
    licenseTransmissions: parseLicenseTransmissions(loc.licenseTransmissions),
  });

  const mapsUrl = (loc: Location) =>
    `https://www.google.com/maps/search/?api=1&query=${loc.latitude},${loc.longitude}${loc.placeId ? `&query_place_id=${loc.placeId}` : ""}`;

  const panel = (
    <LocationPanel
      state={editing}
      consortium={consortium}
      otherPlaces={otherPlaces}
      showLicenseCategories={byLicense}
      onClose={() => setEditing(null)}
      onSubmit={async (values) => {
        if (!editing) return;
        if (editing.mode === "default") {
          await handleUpdateDefault(values);
        } else if (editing.initial?.id) {
          await handleUpdate(editing.initial.id, values);
        } else {
          await handleCreate(values);
        }
      }}
    />
  );

  if (loading) {
    return (
      <div>
        <Skeleton className="h-[26px] w-24" />
        <div className="mt-4 flex flex-col gap-10 sm:flex-row">
          <Skeleton className="h-[200px] w-full rounded-[var(--radius)] sm:w-[300px]" />
          <div className="flex-1">
            <Skeleton className="h-5 w-28" />
            <Skeleton className="mt-2 h-4 w-64" />
            <Skeleton className="mt-10 h-5 w-24" />
            <Skeleton className="mt-2 h-4 w-20" />
          </div>
        </div>
      </div>
    );
  }

  // ── Onboarding: sede non ancora impostata/configurata (proto #config-tab-sede) ──
  if (!sede || !sedeConfigured) {
    return (
      <>
        <FadeIn className="flex min-h-[60vh] flex-col items-center justify-center px-5 py-10 text-center">
          <Image
            src="/images/settings/sede-autoscuola.png"
            alt=""
            width={172}
            height={172}
            className="mb-[22px] size-[172px] select-none object-contain"
          />
          <div className="mb-2 text-xl font-semibold tracking-[-0.2px] text-foreground">
            Imposta la sede della tua autoscuola
          </div>
          <div className="mb-[26px] max-w-[430px] text-base font-normal leading-[1.5] text-[#6a6a6a] [text-wrap:pretty]">
            La sede è il luogo di partenza predefinito di ogni guida. Aggiungila ora per
            iniziare a creare le prenotazioni, poi potrai gestire eventuali luoghi extra.
          </div>
          <Button type="button" size="bare" onClick={startEditSede} className="px-[26px] py-[13px] text-[15px]">
            Imposta la sede
          </Button>
        </FadeIn>
        {panel}
      </>
    );
  }

  const sedeAddress = sede.isPrecise && sede.address ? sede.address : "posizione generica";

  return (
    <FadeIn>
      {/* ── Sede: copertina larga in alto e righe sotto, come la «Sede principale» del mobile ── */}
      <section className="mt-2">
        <SectionHead title="Sede principale" />
        <div className="mt-4 flex flex-col gap-4">
          <SedeCoverCard
            name={sede.name}
            coverPhotoUrl={sede.coverPhotoUrl ?? null}
            onChange={(url) =>
              setLocations((prev) => prev.map((l) => (l.id === sede.id ? { ...l, coverPhotoUrl: url } : l)))
            }
          />
          <div className="min-w-0 flex-1 [&>*:first-child]:pt-0" data-testid="sede-rows">
            <SettingRow
              title="Indirizzo"
              sub={<span className="[overflow-wrap:anywhere]">{sede.name} · {sedeAddress}</span>}
              right={<RowLink onClick={startEditSede}>Modifica</RowLink>}
            />
            {byLicense ? (
              <SettingRow
                title="Patenti"
                sub={<span data-testid="location-licenses">{licenseText(sede, false)}</span>}
                right={<RowLink onClick={startEditSede}>Modifica</RowLink>}
              />
            ) : null}
          </div>
        </div>
      </section>

      {/* ── Luoghi guida: righe di solo testo ── */}
      <section className="mt-12">
        <SectionHead
          title="Altri luoghi"
          sub="Dove le guide possono partire, oltre alla sede."
          action={
            <OutlineButton onClick={() => setEditing({ mode: "custom" })}>
              <IcoPlus size={16} />
              Aggiungi luogo
            </OutlineButton>
          }
        />
        {customs.length === 0 ? (
          <p className="py-5 text-[14px] leading-5 text-[#6a6a6a]">
            Ancora nessuno: un parcheggio, un punto di ritrovo o un&apos;area di esercitazione.
          </p>
        ) : (
          customs.map((loc) => (
            <div
              key={loc.id}
              data-testid={`location-row-${loc.id}`}
              className="-mx-3 flex items-center gap-2 rounded-[14px] px-3 py-3.5 transition-colors duration-150 ease-v2 hover:bg-tile"
            >
              <button
                type="button"
                onClick={() => setEditing({ mode: "custom", initial: editInitial(loc) })}
                className="flex min-w-0 flex-1 cursor-pointer items-center gap-4 text-left"
              >
              <div className="min-w-0 flex-1">
                <div className="truncate text-[16px] leading-5 text-ink">{loc.name}</div>
                <div className="mt-0.5 text-[14px] leading-[18px] text-[#6a6a6a] [overflow-wrap:anywhere]">
                  {addressLabel(loc)}
                </div>
                {byLicense ? (
                  <div className="mt-0.5 text-[14px] leading-[18px] text-[#6a6a6a]" data-testid="location-licenses">
                    {licenseText(loc, true)}
                  </div>
                ) : null}
              </div>
                <span className="shrink-0 text-ink-2"><IcoChevR size={20} /></span>
              </button>
              <button
                type="button"
                aria-label={`Altre azioni per ${loc.name}`}
                aria-haspopup="menu"
                onClick={(e) => {
                  const same = menuOpen && menuFor?.id === loc.id;
                  menuAnchor.current = e.currentTarget;
                  setMenuFor(loc);
                  setMenuOpen(!same);
                }}
                className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-full text-[#222222] transition-colors hover:bg-[#f7f7f7]"
              >
                <IcoDots />
              </button>
            </div>
          ))
        )}
      </section>

      {/* ── Opzioni ── */}
      <section className="mt-12">
        <SectionHead title="Opzioni" />
        <SettingRow
          title="Luoghi diversi per patente"
          sub={
            byLicense
              ? "Ogni luogo fa le sue patenti e il suo cambio; le guide si precompilano nel luogo giusto."
              : "Ogni luogo vale per tutte le patenti."
          }
          right={
            <RowSwitch
              checked={byLicense}
              label="Luoghi diversi per patente"
              onToggle={() => void toggleByLicense()}
              busy={savingByLicense}
            />
          }
        />
        {locationAvailability ? (
          <LocationAvailabilityCard
            settings={locationAvailability}
            activeLocationCount={locations.length}
            onSaved={(patch) =>
              setLocationAvailability((prev) => (prev ? { ...prev, ...patch } : prev))
            }
          />
        ) : null}
      </section>

      <Menu open={menuOpen} onClose={() => setMenuOpen(false)} anchor={menuAnchor}>
        {menuFor?.isPrecise && menuFor.latitude != null && menuFor.longitude != null ? (
          <MenuItem
            onClick={() => {
              window.open(mapsUrl(menuFor), "_blank", "noopener,noreferrer");
              setMenuOpen(false);
            }}
          >
            Apri in Google Maps
          </MenuItem>
        ) : null}
        <MenuItem
          onClick={() => {
            setMenuOpen(false);
            if (menuFor) void handleDelete(menuFor.id, menuFor.name);
          }}
        >
          Elimina luogo
        </MenuItem>
      </Menu>

      {panel}
    </FadeIn>
  );
}
