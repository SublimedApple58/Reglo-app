"use client";

import { useRef, useState } from "react";
import { ImageIcon } from "lucide-react";

import { LoadingDots } from "@/components/ui/loading-dots";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { RowLink } from "@/components/pages/Autoscuole/instructors-v2/shared";

/** Lato lungo inviato al server: sotto il limite body di Vercel, il server poi normalizza a 1600 px. */
const UPLOAD_MAX_SIDE = 2000;

/**
 * Rimpicciolisce nel browser (JPEG, rotazione EXIF applicata) così anche le
 * foto da 10+ MB del telefono passano il limite di 4,5 MB delle funzioni.
 */
async function shrinkForUpload(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, UPLOAD_MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("encode"))), "image/jpeg", 0.88),
  );
}

type Props = {
  name: string;
  coverPhotoUrl: string | null;
  onChange: (url: string | null) => void;
};

/**
 * Foto della sede a sinistra delle righe «Indirizzo» e «Patenti» (REG-639,
 * forma del piano 004 fase 8): 300×200 su #F7F7F7, a 390 px a tutta larghezza
 * sopra le righe. È la copertina che gli istruttori vedono nell'app, in
 * Disponibilità; senza foto l'app ne mostra una d'esempio. Solo la sede ce l'ha.
 */
export function SedeCoverCard({ name, coverPhotoUrl, onChange }: Props) {
  const toast = useFeedbackToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<"upload" | "remove" | null>(null);

  const pick = () => {
    if (!busy) inputRef.current?.click();
  };

  const handleFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || busy) return;
    if (!file.type.startsWith("image/")) {
      toast.error({ description: "Scegli una foto (JPG, PNG o WebP)." });
      return;
    }
    setBusy("upload");
    try {
      const body = new FormData();
      body.append("file", await shrinkForUpload(file), "sede.jpg");
      const res = await fetch("/api/uploads/location-cover", { method: "POST", body });
      const json = (await res.json()) as { success: boolean; data?: { url: string | null }; message?: string };
      if (!json.success) {
        toast.error({ description: json.message ?? "Caricamento non riuscito." });
        return;
      }
      onChange(json.data?.url ?? null);
      toast.success({ description: "Foto della sede aggiornata." });
    } catch {
      toast.error({ description: "Caricamento non riuscito." });
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    if (busy) return;
    setBusy("remove");
    try {
      const res = await fetch("/api/uploads/location-cover", { method: "DELETE" });
      const json = (await res.json()) as { success: boolean; message?: string };
      if (!json.success) {
        toast.error({ description: json.message ?? "Rimozione non riuscita." });
        return;
      }
      onChange(null);
      toast.success({ description: "Foto della sede rimossa." });
    } catch {
      toast.error({ description: "Rimozione non riuscita." });
    } finally {
      setBusy(null);
    }
  };

  // Copertina della sede del mobile (`LocationsScreen`): larga quanto la colonna, raggio delle card.
  const frame = "relative aspect-[3/2] w-full overflow-hidden rounded-card bg-[#f7f7f7] sm:aspect-auto sm:h-[300px]";

  return (
    <div className="w-full" data-testid="sede-cover-card">
      {coverPhotoUrl ? (
        <>
          <div className={frame}>
            {/* eslint-disable-next-line @next/next/no-img-element -- URL pubblico R2, niente ottimizzatore */}
            <img src={coverPhotoUrl} alt={`Foto di ${name}`} className="size-full object-cover" />
            {busy === "upload" ? (
              <div className="absolute inset-0 grid place-items-center bg-white/60">
                <LoadingDots className="text-[#222222]" />
              </div>
            ) : null}
          </div>
          <div className="mt-3 flex gap-4">
            <RowLink onClick={pick} disabled={busy !== null} className="text-[14px]">
              Sostituisci
            </RowLink>
            <span data-testid="sede-cover-remove" className="contents">
              <RowLink onClick={() => void remove()} busy={busy === "remove"} disabled={busy === "upload"} className="text-[14px]">
                Rimuovi
              </RowLink>
            </span>
          </div>
        </>
      ) : (
        <button
          type="button"
          onClick={pick}
          disabled={busy !== null}
          data-testid="sede-cover-upload"
          className={`${frame} grid cursor-pointer place-items-center px-2 text-center transition-colors hover:bg-[#f2f2f2] disabled:cursor-default`}
        >
          {busy === "upload" ? (
            <LoadingDots className="text-[#222222]" />
          ) : (
            <span className="block text-[14px] leading-5 text-[#6a6a6a]">
              <ImageIcon className="mx-auto size-7 text-[#222222]" strokeWidth={1.5} />
              <span className="mt-2 block text-[16px] font-semibold text-[#222222] underline underline-offset-2">
                Carica una foto
              </span>
              <span className="mt-1 block">La copertina che gli istruttori vedono nell&apos;app</span>
            </span>
          )}
        </button>
      )}

      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={handleFile}
        data-testid="sede-cover-input"
      />
    </div>
  );
}
