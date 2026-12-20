"use client";

import { avatarTone } from "@/lib/ui/avatar-tone";
import * as React from "react";

import { cn } from "@/lib/utils";
import { useUserPhotoUrl } from "@/components/ui/user-photo";
import {
  DEFAULT_STUDENT_NAME_ORDER,
  formatStudentName,
  studentInitials,
  type StudentNameOrder,
} from "@/lib/autoscuole/student-name-order";

/**
 * Primitivi condivisi del dettaglio allievo (lista + drawer): avatar, pill di
 * stato, etichette di sezione e link-azione blu. Vivevano dentro
 * `AutoscuoleStudentsPage`; sono qui perché il drawer allievo del CONSORZIO
 * (REG-465) usa lo STESSO linguaggio visivo di quello delle autoscuole normali
 * invece di ridisegnarne uno parallelo. Vedi docs/features/consorzio.md.
 */

// UI v2: avatar senza foto come Airbnb, grigio chiaro con le iniziali #222
// (i tondi neri pieni sembravano macchie nelle liste).
/** Tinta tenue dal nome (avatar unico della web app, `lib/ui/avatar-tone.ts`). */
export const avatarColor = (name: string) => avatarTone(name).bg;

export const initialsOf = (firstName: string, lastName: string) =>
  `${firstName.charAt(0)}${lastName.charAt(0)}`.toUpperCase();

/** "Mario Rossi Verdi" → { firstName: "Mario", lastName: "Rossi Verdi" } */
export const splitFullName = (fullName: string): { firstName: string; lastName: string } => {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  return {
    firstName: parts[0] ?? "",
    lastName: parts.slice(1).join(" "),
  };
};

export type PillTone = "green" | "red" | "amber" | "violet" | "blue" | "gray" | "pink";

// UI v2: niente pillole (regola fissa). Lo stato è una parola a peso regolare,
// colorata solo quando segnala qualcosa (rosso errore, verde fatto).
const PILL_TONES: Record<PillTone, string> = {
  green: "text-[#1a7f50]",
  red: "text-[#c13515]",
  amber: "text-[#8a5a00]",
  violet: "text-[#6a6a6a]",
  // REG-774: niente azzurro nell'interfaccia, il tono «blue» è un grigio scuro.
  blue: "text-[#222222]",
  gray: "text-[#6a6a6a]",
  pink: "text-[#6a6a6a]",
};

export function Pill({
  tone,
  className,
  children,
}: {
  tone: PillTone;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap text-[13px] font-normal",
        PILL_TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function StudentAvatar({
  student,
  size = 40,
  photoUrl: photoUrlProp,
  nameOrder = DEFAULT_STUDENT_NAME_ORDER,
}: {
  student: { id: string; firstName: string; lastName: string };
  size?: number;
  photoUrl?: string | null;
  /** Le iniziali seguono l'ordine con cui il nome è scritto accanto (REG-507). */
  nameOrder?: StudentNameOrder;
}) {
  const fetchedPhotoUrl = useUserPhotoUrl(student.id);
  const photoUrl = photoUrlProp ?? fetchedPhotoUrl;
  if (photoUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={photoUrl}
        alt={formatStudentName(student, nameOrder)}
        className="shrink-0 rounded-full object-cover"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <div
      className="flex shrink-0 items-center justify-center rounded-full font-medium"
      style={{
        width: size,
        height: size,
        background: avatarTone(formatStudentName(student, nameOrder)).bg,
        color: avatarTone(formatStudentName(student, nameOrder)).fg,
        fontSize: size >= 96 ? 30 : size >= 56 ? 20 : 12,
      }}
    >
      {studentInitials(student, nameOrder)}
    </div>
  );
}

/** Etichetta di sezione del drawer ("Anagrafica", "Guide"…). */
export const sectionLabelClass = "mb-4 text-[12px] font-semibold text-[#929292]";

/** Link-azione inline: nero sottolineato (REG-774, niente blu; prima #428bff) */
export const inlineLinkClass =
  "cursor-pointer text-[12px] font-medium text-[#222222] underline decoration-[1.5px] underline-offset-[3px] hover:decoration-2 disabled:cursor-default disabled:opacity-50";
