"use client";

import * as React from "react";
import { AnimatePresence, motion } from "motion/react";

import { Btn, styles as kit } from "@/components/agenda-v3/kit";
import { RowLink } from "@/components/pages/Autoscuole/instructors-v2/shared";
import { PROTO_INPUT } from "@/components/ui/proto-styles";
import { updateAutoscuolaInstructor } from "@/lib/actions/autoscuole.actions";

/**
 * Scheda «Dati» dell'istruttore (piano 014, Gestionale acceso): nome e cognome
 * separati, come li vuole il Portale per le esercitazioni di guida (WSDL
 * `EsercitazioniType`, max 35 caratteri). Riga che si apre sul posto, come i
 * Dettagli del veicolo.
 */
export function InstructorDataTab({
  instructor,
  onSaved,
  toast,
}: {
  instructor: { id: string; name: string; firstName?: string | null; lastName?: string | null };
  onSaved: (patch: { firstName: string | null; lastName: string | null }) => void;
  toast: { success: (o: { description: string }) => void; error: (o: { description: string }) => void };
}) {
  // Proposta dal nome per intero: prima parola = nome, il resto = cognome.
  const guess = React.useMemo(() => {
    const parts = instructor.name.trim().split(/\s+/);
    return { first: parts[0] ?? "", last: parts.slice(1).join(" ") };
  }, [instructor.name]);
  const [editing, setEditing] = React.useState(false);
  const [first, setFirst] = React.useState("");
  const [last, setLast] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  const open = () => {
    setFirst(instructor.firstName ?? guess.first);
    setLast(instructor.lastName ?? guess.last);
    setEditing(true);
  };
  const changed = first.trim() !== (instructor.firstName ?? "") || last.trim() !== (instructor.lastName ?? "");
  const valid = first.trim().length > 0 && last.trim().length > 0;

  const save = async () => {
    setSaving(true);
    const res = await updateAutoscuolaInstructor({ instructorId: instructor.id, firstName: first.trim(), lastName: last.trim() });
    setSaving(false);
    if (!res.success) {
      toast.error({ description: res.message ?? "Impossibile salvare." });
      return;
    }
    onSaved({ firstName: first.trim(), lastName: last.trim() });
    setEditing(false);
    toast.success({ description: "Dati salvati." });
  };

  const value =
    instructor.firstName && instructor.lastName ? `${instructor.firstName} ${instructor.lastName}` : "Da inserire";

  return (
    <div data-testid="instructor-data">
      <div className="border-b border-[#ebebeb] py-6" data-testid="instructor-row-legal-name">
        <div className="flex items-start justify-between gap-6">
          <div className="min-w-0">
            <div className="text-[16px] leading-5 text-[#222222]">Nome e cognome</div>
            <div className="mt-1 text-[14px] leading-[18px] text-[#6a6a6a]">
              {editing ? "Come sul documento: vanno nelle guide registrate sul Portale." : value}
            </div>
          </div>
          {editing ? (
            <RowLink onClick={() => setEditing(false)} disabled={saving}>
              Annulla
            </RowLink>
          ) : (
            <RowLink onClick={open}>{instructor.firstName ? "Modifica" : "Inserisci"}</RowLink>
          )}
        </div>
        <AnimatePresence initial={false}>
          {editing ? (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.22, ease: [0.2, 0, 0, 1] }}
              className="overflow-hidden"
            >
              <div className={`${kit.layer} pt-5`}>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block">
                    <div className="mb-2 text-[14px] text-[#222222]">Nome</div>
                    <input value={first} maxLength={35} onChange={(e) => setFirst(e.target.value)} className={PROTO_INPUT} autoFocus />
                  </label>
                  <label className="block">
                    <div className="mb-2 text-[14px] text-[#222222]">Cognome</div>
                    <input value={last} maxLength={35} onChange={(e) => setLast(e.target.value)} className={PROTO_INPUT} />
                  </label>
                </div>
                <div className="mt-5">
                  <Btn
                    variant="primary"
                    loading={saving}
                    disabled={!changed || !valid}
                    onClick={() => void save()}
                    data-testid="instructor-data-save"
                    className="h-12 px-6 text-[16px]"
                  >
                    Salva
                  </Btn>
                </div>
              </div>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
    </div>
  );
}
