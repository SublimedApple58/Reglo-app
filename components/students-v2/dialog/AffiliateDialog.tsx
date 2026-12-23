"use client";

/** Vista ridotta della consorziata senza Reglo (REG-429) nel dialog: stesse scritture di `../AffiliateProfile.tsx`. */

import * as React from "react";

import { Btn, Choice, Face, FieldInput, Row, Rows } from "@/components/agenda-v3/kit";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { setAffiliateStudentLicense, setAffiliateStudentPhase, updateAffiliateStudentPhone } from "@/lib/actions/affiliate.actions";
import { TRANSMISSIONS, licenseCategoryShort } from "@/lib/autoscuole/license";
import { formatStudentName, type StudentNameOrder } from "@/lib/autoscuole/student-name-order";
import { cn } from "@/lib/utils";

import type { Student, StudentsBoot } from "../model";
import { PHASE_LABEL, licenseLine } from "../profile-model";
import { CATEGORY_ORDER } from "../StudentProfile";
import { Layer, ProfileDialog, Section, useStack } from "./ProfileDialog";
import d from "./dialog.module.css";
import { LineIcon } from "@/components/ui/line-icon";
import { patchBoot } from "../students-cache";
import p from "../profile.module.css";
import s from "../students.module.css";

type Phase = "PRATICA" | "PATENTATO";
type Sheet = "percorso" | "patente" | "fase" | "contatti";

export function AffiliateDialog({
  studentId,
  companyId,
  boot,
  order,
  open: isOpen,
  origin,
  onClose,
  onExited,
}: {
  studentId: string;
  companyId: string | null;
  boot: StudentsBoot | null;
  order: StudentNameOrder;
  open: boolean;
  origin: HTMLElement | null;
  onClose: () => void;
  onExited: () => void;
}) {
  const toast = useFeedbackToast();
  const row: Student | null = boot?.students.find((x) => x.id === studentId) ?? null;
  const nav = useStack<Sheet>(() => []);
  const [busy, setBusy] = React.useState(false);
  const [dLicense, setDLicense] = React.useState({ c: "B", t: "manual" });
  const [dPhase, setDPhase] = React.useState<Phase>("PRATICA");
  const [dPhone, setDPhone] = React.useState("");
  const patchRow = (patch: Partial<Student>) => {
    if (companyId) patchBoot(companyId, (b) => ({ ...b, students: b.students.map((x) => (x.id === studentId ? { ...x, ...patch } : x)) }));
  };
  const open = (next: Sheet) => {
    if (!row) return;
    if (next === "patente") setDLicense({ c: row.licenseCategory ?? "B", t: row.transmission ?? "manual" });
    if (next === "fase") setDPhase(row.studentPhase === "PATENTATO" ? "PATENTATO" : "PRATICA");
    if (next === "contatti") setDPhone(row.phone ?? "");
    nav.push(next);
  };
  const save = async (run: () => Promise<{ success: boolean; message?: string }>, patch: Partial<Student>) => {
    setBusy(true);
    const r = await run();
    setBusy(false);
    if (!r.success) return void toast.error({ description: r.message ?? "Non è andata. Riprova." });
    patchRow(patch);
    toast.success({ description: r.message ?? "Salvato." });
    nav.pop();
  };

  if (!row) {
    return (
      <ProfileDialog open={isOpen} origin={origin} label="Scheda allievo" onClose={onClose} onExited={onExited}>
        <Layer>
          <div className={s.empty}>
            <b>Allievo non trovato</b>
            <span>Forse il consorzio l&apos;ha tolto dalla tua autoscuola.</span>
          </div>
        </Layer>
      </ProfileDialog>
    );
  }

  const name = formatStudentName(row, order) || "Senza nome";
  const phase: Phase = row.studentPhase === "PATENTATO" ? "PATENTATO" : "PRATICA";
  const done = row.summary.completedLessons;
  const license = { licenseCategory: row.licenseCategory ?? null, transmission: row.transmission ?? null };

  const contentOf = (sheet: Sheet) => {
    switch (sheet) {
      case "percorso":
        return {
          key: "percorso",
          body: (
            <>
              <div className={s.ptitle}>Percorso</div>
              <Rows>
                <Row k="Patente" onClick={() => open("patente")}>
                  {row.licenseCategory ? licenseLine(license) : "Da scegliere"}
                </Row>
                <Row k="Fase" onClick={() => open("fase")}>
                  {PHASE_LABEL[phase]}
                </Row>
                <Row k="Guide fatte">{done === 1 ? "1 guida col consorzio" : `${done} guide col consorzio`}</Row>
              </Rows>
            </>
          ),
        };
      case "patente": {
        const unchanged = dLicense.c === (row.licenseCategory ?? null) && dLicense.t === (row.transmission ?? null);
        return {
          key: "patente",
          footer: (
            <Btn
              variant="primary"
              size="lg"
              block
              disabled={unchanged}
              loading={busy}
              onClick={() =>
                void save(
                  () => setAffiliateStudentLicense({ userId: studentId, licenseCategory: dLicense.c, transmission: dLicense.t }),
                  { licenseCategory: dLicense.c, transmission: dLicense.t },
                )
              }
            >
              Salva
            </Btn>
          ),
          body: (
            <>
              <div className={s.ptitle}>Patente</div>
              <div className={s.lbl}>Categoria</div>
              <div className={s.chips}>
                {CATEGORY_ORDER.map((c) => (
                  <button key={c} type="button" aria-pressed={dLicense.c === c} className={cn(s.chip, dLicense.c === c && s.chipOn)} onClick={() => setDLicense((d) => ({ ...d, c }))}>
                    {licenseCategoryShort(c)}
                  </button>
                ))}
              </div>
              <div className={s.lbl}>Cambio</div>
              <SegmentedControl
                fluid
                value={dLicense.t}
                onChange={(t) => setDLicense((d) => ({ ...d, t }))}
                options={TRANSMISSIONS.map((t) => ({ value: t, label: t === "manual" ? "Manuale" : "Automatico" }))}
              />
            </>
          ),
        };
      }
      case "fase":
        return {
          key: "fase",
          footer: (
            <Btn
              variant="primary"
              size="lg"
              block
              disabled={dPhase === phase}
              loading={busy}
              onClick={() => void save(() => setAffiliateStudentPhase({ userId: studentId, phase: dPhase }), { studentPhase: dPhase })}
            >
              Salva
            </Btn>
          ),
          body: (
            <>
              <div className={s.ptitle}>Fase</div>
              {/* le fasi del consorzio, che la teoria non ce l'ha */}
              <Choice
                value={dPhase}
                onChange={setDPhase}
                options={[
                  { value: "PRATICA", label: "Pratica", sub: "Foglio rosa: fa le guide" },
                  { value: "PATENTATO", label: "Patentato", sub: "Ha preso la patente" },
                ]}
              />
            </>
          ),
        };
      case "contatti":
        return {
          key: "contatti",
          footer: (
            <Btn
              variant="primary"
              size="lg"
              block
              disabled={dPhone.trim() === (row.phone ?? "") || dPhone.trim().length < 5}
              loading={busy}
              onClick={() => void save(() => updateAffiliateStudentPhone({ userId: studentId, phone: dPhone }), { phone: dPhone.trim() })}
            >
              Salva
            </Btn>
          ),
          body: (
            <>
              <div className={s.ptitle}>Telefono</div>
              <p className={s.plead}>È l&apos;unico recapito: non entra nell&apos;app.</p>
              <FieldInput type="tel" inputMode="tel" autoComplete="off" placeholder="Numero di cellulare" value={dPhone} onChange={(e) => setDPhone(e.target.value)} />
            </>
          ),
        };
    }
  };

  const rows: Array<{ k: Sheet; title: string; text: string }> = [
    { k: "percorso", title: "Percorso", text: `${licenseLine(license)} · ${PHASE_LABEL[phase]}` },
    { k: "contatti", title: "Telefono", text: row.phone || "Nessun telefono" },
  ];
  return (
    <ProfileDialog
      open={isOpen}
      origin={origin}
      label={name}
      testId="student-dialog-affiliate"
      onClose={onClose}
      onExited={onExited}
      aside={
        <>
          <div className={d.who}>
            <Face name={name} size={128} />
            <div className={d.name}>{name}</div>
            <div className={d.meta}>
              {PHASE_LABEL[phase]} · {licenseLine(license)}
            </div>
          </div>
          <div className={d.figures}>
            <div className={d.figure}>
              <span>Guide fatte</span>
              <b>{done}</b>
            </div>
          </div>
          <div className={d.facts}>
            <div className={d.fact}>
              <LineIcon name="phone" size={22} />
              <span>{row.phone || <span className={p.muted}>Nessun telefono</span>}</span>
            </div>
          </div>
        </>
      }
    >
      <Layer covered={nav.depth > 0}>
        <Section title="Dati">
          {rows.map((x) => (
            <div key={x.k} className={d.kv}>
              <span>{x.title}</span>
              <span>{x.text}</span>
              <Btn variant="secondary" aria-label={`Modifica ${x.title}`} onClick={() => open(x.k)}>
                Modifica
              </Btn>
            </div>
          ))}
        </Section>
      </Layer>
      {nav.items.map((it) => {
        const c = contentOf(it.route);
        return (
          <Layer key={it.id} open={it.open} covered={it.covered} onBack={nav.pop} footer={"footer" in c ? c.footer : undefined}>
            {c.body}
          </Layer>
        );
      })}
    </ProfileDialog>
  );
}
