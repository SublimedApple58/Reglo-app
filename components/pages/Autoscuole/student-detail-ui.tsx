"use client";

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

// UI v2: avatar senza foto come Airbnb, solo neutri scuri con l'iniziale bianca.
const AVATAR_COLORS = ["#222222", "#3f3f3f", "#555555"];

export const avatarColor = (id: string) => {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
};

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

const PILL_TONES: Record<PillTone, string> = {
  green: "border-[#c5e8d4] bg-[#f0faf4] text-[#1a7f50]",
  red: "border-[#fad4cc] bg-[#fff4f2] text-[#c13515]",
  amber: "border-[#f0e060] bg-[#fffce0] text-[#7a6a00]",
  violet: "border-[#e2d0fa] bg-[#f3e8ff] text-[#7c3aed]",
  // REG-774: niente azzurro nell'interfaccia, il tono «blue» è un grigio scuro.
  blue: "border-[#dddddd] bg-[#f7f7f7] text-[#222222]",
  gray: "border-[#dddddd] bg-[#f7f7f7] text-[#929292]",
  pink: "border-[#f0c8df] bg-[#fdf0f6] text-[#92174d]",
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
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-[3px] text-[12px] font-semibold",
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
      className="flex shrink-0 items-center justify-center rounded-full font-semibold text-white"
      style={{
        width: size,
        height: size,
        background: avatarColor(student.id),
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
