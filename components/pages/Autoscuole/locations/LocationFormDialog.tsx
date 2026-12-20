"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { MapPin, Search, X } from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";
import { InlineToggle } from "@/components/ui/inline-toggle";
import { LoadingDots } from "@/components/ui/loading-dots";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { licenseCategoryGroupsForMode } from "@/lib/autoscuole/license";
import { type LessonTransmission } from "@/lib/autoscuole/location-for-license";
import { LicenseTransmissionPicker } from "./LicenseTransmissionPicker";
import { cn } from "@/lib/utils";
import { usePlacesAutocomplete, type PlaceSuggestion } from "./use-places-autocomplete";
import { Button } from "@/components/ui/button";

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

export type LocationFormDialogProps = {
  open: boolean;
  onClose: () => void;
  mode: "default" | "custom";
  initialValue?: Partial<LocationFormValues> & { id?: string };
  onSubmit: (values: LocationFormValues) => Promise<void>;
  /** Picker patenti: lista consorzio (C1/D1/CQC/ADR) invece di quella storica. */
  consortium?: boolean;
  /**
   * Patente → nomi degli ALTRI luoghi che la fanno (REG-725: la stessa patente
   * può stare in più luoghi). Solo informativo: «Anche su …» nella riga del cambio.
   */
  otherPlaces?: Record<string, string[]>;
  /** Interruttore «Luoghi diversi per tipo di patente» (pane Sede e luoghi).
   *  Spento, la sezione in fondo non si mostra: ogni luogo fa tutte le patenti.
   *  Le categorie già salvate restano in database e non vengono toccate. */
  showLicenseCategories?: boolean;
};

/** Input della modale dal proto: bg #f7f7f7, bordo 1.5 #ededed, radius 12,
 *  al focus bordo near-black e fondo bianco. */
const FIELD_CLASS =
  "h-12 w-full rounded-[var(--radius)] bg-white px-4 text-[16px] font-normal text-foreground shadow-clay-sink outline-none transition-shadow placeholder:text-[#929292] focus:shadow-clay-focus";

/**
 * Modale sede/luogo guida dal proto (sedeModalOpen): card 480px radius 20,
 * header centrato con illustrazione (sede-autoscuola / luogo-guida), campi
 * su fondo #f7f7f7, toggle "Posizione precisa", footer Annulla + CTA pill
 * navy "Salva luogo" (grigia finché il nome è vuoto, LoadingDots in salvataggio).
 * La logica (autocomplete Google Places con session token, coordinate,
 * validazione) è invariata rispetto alla versione precedente.
 */
export function LocationFormDialog({
  open,
  onClose,
  mode,
  initialValue,
  onSubmit,
  consortium = false,
  otherPlaces = {},
  showLicenseCategories = true,
}: LocationFormDialogProps) {
  const [name, setName] = useState("");
  const [isPrecise, setIsPrecise] = useState(true);
  const [address, setAddress] = useState("");
  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);
  const [placeId, setPlaceId] = useState<string | null>(null);
  const [licenseCategories, setLicenseCategories] = useState<string[]>([]);
  const [licenseTransmissions, setLicenseTransmissions] = useState<
    Record<string, LessonTransmission>
  >({});
  const [saving, setSaving] = useState(false);
  const toast = useFeedbackToast();
  // Autocompletamento Places (REG-396), estratto in un hook in REG-656.
  const places = usePlacesAutocomplete(address, isPrecise);
  const { suggestions, searching, resetSession } = places;

  useEffect(() => {
    if (open) {
      resetSession();
      setName(initialValue?.name ?? (mode === "default" ? "Sede dell'autoscuola" : ""));
      setIsPrecise(initialValue?.isPrecise ?? false);
      setAddress(initialValue?.address ?? "");
      setLatitude(initialValue?.latitude ?? null);
      setLongitude(initialValue?.longitude ?? null);
      setPlaceId(initialValue?.placeId ?? null);
      setLicenseCategories(initialValue?.licenseCategories ?? []);
      setLicenseTransmissions(initialValue?.licenseTransmissions ?? {});
    }
  }, [open, mode, initialValue, resetSession]);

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
    if (!name.trim() || name.trim().length < 2) return false;
    if (isPrecise) {
      return Boolean(address && latitude != null && longitude != null);
    }
    return true;
  }, [name, isPrecise, address, latitude, longitude]);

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
        // Interruttore spento = la sezione non si vede: non si manda niente,
        // altrimenti si cancellerebbero le patenti salvate senza che nessuno
        // abbia chiesto di cancellarle.
        licenseCategories: showLicenseCategories ? licenseCategories : undefined,
        licenseTransmissions: showLicenseCategories ? licenseTransmissions : undefined,
      });
      onClose();
    } catch (error) {
      toast.error({
        description:
          error instanceof Error ? error.message : "Errore di salvataggio.",
      });
    } finally {
      setSaving(false);
    }
  };

  const licenseGroups = useMemo(
    () => licenseCategoryGroupsForMode(consortium),
    [consortium],
  );
  // Bordi di intestazione e piede: compaiono solo quando c'è contenuto
  // nascosto sopra o sotto, così da fermi la modale resta pulita.
  const bodyRef = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ top: false, bottom: false });
  const measureEdges = useCallback(() => {
    const el = bodyRef.current;
    if (!el) return;
    const top = el.scrollTop > 1;
    const bottom = el.scrollTop + el.clientHeight < el.scrollHeight - 1;
    setEdges((prev) => (prev.top === top && prev.bottom === bottom ? prev : { top, bottom }));
  }, []);
  useEffect(() => {
    if (!open) return;
    const el = bodyRef.current;
    if (!el) return;
    measureEdges();
    // Il contenuto cambia altezza (righe del cambio, indirizzo, suggerimenti):
    // si rimisura sia sul contenitore sia sul suo contenuto.
    const ro = new ResizeObserver(measureEdges);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => ro.disconnect();
  }, [open, measureEdges]);

  const isEditSede = mode === "default";
  const title = isEditSede
    ? "Sede dell'autoscuola"
    : initialValue?.id
      ? "Modifica luogo guida"
      : "Nuovo luogo guida";
  // Solo la sede ha una riga d'aiuto: dice chi può modificarla.
  const subtitle = isEditSede ? "Modificabile solo dal titolare. Usata come luogo di default." : null;

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      {/* X di default del DialogContent nascosta: il proto usa la sua tonda #f7f7f7 */}
      <DialogContent className="flex max-h-[calc(100dvh-32px)] max-w-[520px] flex-col gap-0 overflow-hidden p-0 [&>button:last-child]:hidden">
        {/* ── Intestazione Airbnb: titolo centrato, X nuda, filo sotto ── */}
        <div className="relative flex min-h-16 shrink-0 items-center justify-center border-b border-[#ebebeb] px-14">
          <DialogTitle className="text-[16px] font-semibold text-[#222222]">{title}</DialogTitle>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi"
            className="absolute right-2.5 top-1/2 flex size-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-transparent transition-colors duration-200 hover:bg-[#f7f7f7]"
          >
            <X className="size-4 text-[#222222]" strokeWidth={2} />
          </button>
        </div>

        {/* ── Corpo scorrevole ── */}
        <div
          ref={bodyRef}
          onScroll={measureEdges}
          className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-6 pb-6 pt-5 max-sm:px-5"
          data-testid="location-dialog-body"
        >
          <div>
        {subtitle && <p className="mb-5 text-[14px] leading-[1.45] text-[#6a6a6a]">{subtitle}</p>}
        {/* ── Nome ── */}
        <div className="mb-2 text-[14px] font-normal text-[#222222]">Nome del luogo</div>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Es. Sede principale, Parcheggio stazione…"
          maxLength={80}
          autoFocus
          className={FIELD_CLASS}
        />

        {/* ── Posizione precisa ── */}
        <div
          role="switch"
          tabIndex={0}
          aria-checked={isPrecise}
          onClick={() => setIsPrecise((v) => !v)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              setIsPrecise((v) => !v);
            }
          }}
          className="mt-2 flex w-full cursor-pointer select-none items-center justify-between gap-6 border-b border-[#ebebeb] py-5"
        >
          <div className="min-w-0">
            <div className="text-base font-normal text-[#222222]">Posizione precisa</div>
            <div className="mt-1 text-sm font-normal leading-[1.45] text-[#6a6a6a]">
              Gli allievi potranno aprire il luogo in Google Maps.
            </div>
          </div>
          <InlineToggle checked={isPrecise} size="lg" decorative />
        </div>

        {/* ── Indirizzo (solo posizione precisa) ── */}
        {isPrecise && (
          <>
            <div className="mb-2 mt-5 text-[14px] font-normal text-[#222222]">Indirizzo</div>
            <div className="relative">
              <div className="flex h-12 items-center gap-2.5 rounded-[var(--radius)] bg-white px-4 shadow-clay-sink transition-shadow focus-within:shadow-clay-focus">
                <Search className="size-4 shrink-0 text-[#6a6a6a]" strokeWidth={1.8} />
                <input
                  value={address}
                  onChange={(e) => {
                    places.typed();
                    setAddress(e.target.value);
                    setPlaceId(null);
                    setLatitude(null);
                    setLongitude(null);
                  }}
                  placeholder="Es. Via Roma 14, Milano"
                  className="min-w-0 flex-1 bg-transparent text-[16px] font-normal text-foreground outline-none placeholder:text-[#929292]"
                />
                {searching && <LoadingDots className="shrink-0 scale-[0.6] text-[#a8a8a8]" />}
              </div>
              {suggestions.length > 0 && (
                <div className="absolute z-50 mt-1.5 w-full overflow-hidden rounded-[var(--radius)] border-0 bg-white p-1.5 shadow-dropdown">
                  {suggestions.map((s) => (
                    <button
                      key={s.placeId}
                      type="button"
                      onClick={() => selectSuggestion(s)}
                      className="flex w-full cursor-pointer items-start gap-3 rounded-[8px] px-3 py-2.5 text-left text-[15px] transition-colors hover:bg-[#f7f7f7]"
                    >
                      <MapPin className="mt-0.5 size-4 shrink-0 text-[#929292]" strokeWidth={1.6} />
                      <div className="min-w-0">
                        <div className="truncate font-normal text-[#222222]">{s.primaryText}</div>
                        <div className="truncate text-[13px] font-normal text-[#6a6a6a]">
                          {s.secondaryText}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="mt-2 text-[13px] font-normal leading-[1.45] text-[#6a6a6a]">
              Gli allievi lo vedono nel dettaglio della guida.
            </div>
          </>
        )}

        {showLicenseCategories && (
          <LicenseTransmissionPicker
            groups={licenseGroups}
            categories={licenseCategories}
            transmissions={licenseTransmissions}
            onCategoriesChange={setLicenseCategories}
            onTransmissionsChange={setLicenseTransmissions}
            otherPlaces={otherPlaces}
          />
        )}
          </div>
        </div>

        {/* ── Piede: Annulla + Salva, sempre raggiungibili ── */}
        <div
          className={cn(
            "flex shrink-0 items-center justify-between gap-3.5 border-t border-[#ebebeb] px-6 py-4 max-sm:px-5",
          )}
        >
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="-ml-2 cursor-pointer select-none rounded-[8px] px-2 py-[11px] text-base font-semibold text-[#222222] underline underline-offset-2 transition-colors hover:bg-[#f7f7f7]"
          >
            Annulla
          </button>
          <Button
            type="button"
            size="bare"
            onClick={handleSubmit}
            disabled={!canSubmit}
            loading={saving}
            className="flex h-12 min-w-[140px] select-none gap-[7px] px-6 text-base"
          >
            Salva luogo
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
