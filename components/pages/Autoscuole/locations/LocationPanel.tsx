"use client";

import { useEffect, useMemo, useState } from "react";

import { Btn } from "@/components/agenda-v3/kit";
import { LoadingDots } from "@/components/ui/loading-dots";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { PanelTitle, SettingsSidePanel } from "@/components/pages/Autoscuole/settings-v2/atoms";
import { licenseCategoryGroupsForMode } from "@/lib/autoscuole/license";
import { type LessonTransmission } from "@/lib/autoscuole/location-for-license";
import { FIELD_LABEL, LicenseTransmissionPicker } from "./LicenseTransmissionPicker";
import { usePlacesAutocomplete, type PlaceSuggestion } from "./use-places-autocomplete";

export type LocationFormValues = {
  name: string;
  isPrecise: boolean;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  placeId: string | null;
  /** Tipi di patente serviti dal luogo (REG-409). `undefined` quando
   *  l'interruttore è spento: il backend lascia invariato ciò che è salvato,
   *  invece di azzerarlo con una lista vuota che l'utente non ha mai visto. */
  licenseCategories?: string[];
  /** REG-725: cambio per patente (assente = entrambi). Segue `licenseCategories`. */
  licenseTransmissions?: Record<string, LessonTransmission>;
};

export type LocationPanelState = {
  mode: "default" | "custom";
  initial?: Partial<LocationFormValues> & { id?: string };
};

const IcoSearch = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#222222" strokeWidth="2" strokeLinecap="round" aria-hidden>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" />
  </svg>
);

/**
 * Pannello laterale «Aggiungi luogo» / «Modifica» / sede (piano 004 fase 8,
 * anteprima approvata `sede-panel`): Nome flottante, Indirizzo con ricerca e
 * suggerimenti in sovrapposizione sotto il campo (il modulo non si sposta),
 * patenti a tessere e cambio. Prende il posto del vecchio `LocationFormDialog`:
 * stessa validazione e stessi valori inviati.
 *
 * «Posizione precisa» non è più un interruttore: un indirizzo scelto dai
 * suggerimenti è la posizione precisa, il campo vuoto è la posizione generica.
 */
export function LocationPanel({
  state,
  onClose,
  onSubmit,
  consortium = false,
  otherPlaces = {},
  showLicenseCategories = true,
}: {
  /** `null` = pannello chiuso (resta montato per lo scorrimento). */
  state: LocationPanelState | null;
  onClose: () => void;
  onSubmit: (values: LocationFormValues) => Promise<void>;
  consortium?: boolean;
  /** Patente → nomi degli ALTRI luoghi che la fanno (REG-725), solo informativo. */
  otherPlaces?: Record<string, string[]>;
  /** Interruttore «Luoghi diversi per patente»: spento, niente patenti né cambio. */
  showLicenseCategories?: boolean;
}) {
  const open = state !== null;
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);
  const [placeId, setPlaceId] = useState<string | null>(null);
  const [licenseCategories, setLicenseCategories] = useState<string[]>([]);
  const [licenseTransmissions, setLicenseTransmissions] = useState<Record<string, LessonTransmission>>({});
  const [saving, setSaving] = useState(false);
  const [focused, setFocused] = useState(false);
  const toast = useFeedbackToast();
  const places = usePlacesAutocomplete(address, open);
  const { suggestions, searching, resetSession } = places;

  const mode = state?.mode ?? "custom";
  const initial = state?.initial;
  const isSede = mode === "default";
  const isNew = !isSede && !initial?.id;
  const key = state ? `${mode}-${initial?.id ?? "new"}` : "closed";

  useEffect(() => {
    if (!state) return;
    resetSession();
    const init = state.initial;
    setName(init?.name ?? (state.mode === "default" ? "Sede dell'autoscuola" : ""));
    // Posizione generica = campo vuoto, anche se in database era rimasto un indirizzo.
    setAddress(init?.isPrecise ? init?.address ?? "" : "");
    setLatitude(init?.isPrecise ? init?.latitude ?? null : null);
    setLongitude(init?.isPrecise ? init?.longitude ?? null : null);
    setPlaceId(init?.isPrecise ? init?.placeId ?? null : null);
    setLicenseCategories(init?.licenseCategories ?? []);
    setLicenseTransmissions(init?.licenseTransmissions ?? {});
    setSaving(false);
    // Si riparte solo quando cambia il luogo aperto, non a ogni render del genitore.
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const isPrecise = address.trim().length > 0;

  const selectSuggestion = async (suggestion: PlaceSuggestion) => {
    try {
      const picked = await places.select(suggestion);
      if (!picked) {
        toast.error({ description: "Impossibile leggere il luogo selezionato." });
        return;
      }
      setAddress(picked.address);
      setLatitude(picked.latitude);
      setLongitude(picked.longitude);
      setPlaceId(picked.placeId);
    } catch {
      toast.error({ description: "Errore nella selezione del luogo." });
    }
  };

  const canSubmit = useMemo(() => {
    if (name.trim().length < 2) return false;
    // Indirizzo scritto ma non scelto dai suggerimenti: manca la posizione.
    if (isPrecise) return latitude != null && longitude != null;
    return true;
  }, [name, isPrecise, latitude, longitude]);

  const handleSubmit = async () => {
    if (!canSubmit || saving) return;
    setSaving(true);
    try {
      await onSubmit({
        name: name.trim(),
        isPrecise,
        address: isPrecise ? address.trim() : null,
        latitude: isPrecise ? latitude : null,
        longitude: isPrecise ? longitude : null,
        placeId: isPrecise ? placeId : null,
        licenseCategories: showLicenseCategories ? licenseCategories : undefined,
        licenseTransmissions: showLicenseCategories ? licenseTransmissions : undefined,
      });
      onClose();
    } catch (error) {
      toast.error({ description: error instanceof Error ? error.message : "Errore di salvataggio." });
    } finally {
      setSaving(false);
    }
  };

  const licenseGroups = useMemo(() => licenseCategoryGroupsForMode(consortium), [consortium]);

  const title = isSede ? "Sede" : isNew ? "Aggiungi luogo" : "Modifica luogo";
  const sub = isSede
    ? "Il luogo di partenza predefinito. La modifica solo il titolare."
    : "Un posto dove le guide possono partire.";
  const showSuggestions = focused && suggestions.length > 0;

  return (
    <SettingsSidePanel
      open={open}
      onClose={onClose}
      contentKey={key}
      footer={
        <Btn
          variant="primary"
          size="lg"
          block
          loading={saving}
          disabled={!canSubmit}
          onClick={() => void handleSubmit()}
          data-testid="location-panel-save"
        >
          {isNew ? "Aggiungi luogo" : "Salva"}
        </Btn>
      }
    >
      <div data-testid="location-dialog-body">
        <div className="mb-6">
          <PanelTitle title={title} sub={sub} />
        </div>

        {/* ── Nome, campo flottante come «Aggiungi istruttore» ── */}
        <label className="flex min-h-[56px] cursor-text flex-col justify-center rounded-[var(--radius)] border border-[#b0b0b0] bg-white px-3.5 py-2 focus-within:shadow-[inset_0_0_0_1px_#222222] focus-within:border-[#222222]">
          <span className="text-[12px] leading-4 text-[#6a6a6a]">Nome</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Es. Parcheggio stazione"
            maxLength={80}
            autoComplete="off"
            className="w-full border-0 bg-transparent p-0 text-[16px] leading-6 text-[#222222] outline-none placeholder:text-[#b0b0b0]"
          />
        </label>

        {/* ── Indirizzo: i suggerimenti si sovrappongono, il modulo resta fermo ── */}
        <div className={FIELD_LABEL}>Indirizzo</div>
        <div className="relative">
          <label className="flex h-14 cursor-text items-center gap-2.5 rounded-[var(--radius)] border border-[#b0b0b0] bg-white px-3.5 focus-within:border-[#222222] focus-within:shadow-[inset_0_0_0_1px_#222222]">
            <IcoSearch />
            <input
              value={address}
              onChange={(e) => {
                places.typed();
                setAddress(e.target.value);
                setPlaceId(null);
                setLatitude(null);
                setLongitude(null);
              }}
              onFocus={() => setFocused(true)}
              // Il tocco su un suggerimento arriva prima della sfocatura (onMouseDown).
              onBlur={() => setFocused(false)}
              placeholder="Cerca un indirizzo"
              aria-label="Indirizzo"
              autoComplete="off"
              className="min-w-0 flex-1 bg-transparent text-[16px] text-[#222222] outline-none placeholder:text-[#929292]"
            />
            {searching ? <LoadingDots className="shrink-0 scale-[0.6] text-[#a8a8a8]" /> : null}
          </label>
          {showSuggestions ? (
            <div className="absolute inset-x-0 top-full z-10 mt-2 animate-[settings-fade_150ms_ease-out] overflow-hidden rounded-[var(--radius)] border border-[#ebebeb] bg-white shadow-[0_6px_16px_rgba(0,0,0,0.12)]">
              {suggestions.map((s) => (
                <button
                  key={s.placeId}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => void selectSuggestion(s)}
                  className="block w-full cursor-pointer border-t border-[#ebebeb] px-3.5 py-3 text-left transition-colors first:border-t-0 hover:bg-[#f7f7f7]"
                >
                  <span className="block truncate text-[15px] leading-5 text-[#222222]">{s.primaryText}</span>
                  <span className="block truncate text-[13px] leading-[18px] text-[#6a6a6a]">{s.secondaryText}</span>
                </button>
              ))}
            </div>
          ) : null}
        </div>
        <p className="mt-2 text-[14px] leading-5 text-[#6a6a6a]">
          {isPrecise ? "Gli allievi lo aprono in Google Maps dal dettaglio della guida." : "Vuoto = posizione generica."}
        </p>

        {showLicenseCategories ? (
          <LicenseTransmissionPicker
            key={key}
            groups={licenseGroups}
            categories={licenseCategories}
            transmissions={licenseTransmissions}
            onCategoriesChange={setLicenseCategories}
            onTransmissionsChange={setLicenseTransmissions}
            otherPlaces={otherPlaces}
          />
        ) : null}
      </div>
    </SettingsSidePanel>
  );
}
