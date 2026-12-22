"use client";

/**
 * Allievi v2 — scheda della consorziata senza Reglo (vista ridotta, REG-429;
 * piano 003, fase 6). Stessa pagina intera della scheda vera, ma il servizio
 * spento alimenta solo l'anagrafica: patente, fase (Pratica / Patentato, le
 * fasi del consorzio) e telefono. Niente tab, niente registro guide: la scheda
 * si compone dalla riga già in elenco, quindi si disegna subito e senza attese.
 */

import * as React from "react";

import { Back } from "@/components/agenda-v3/panel-kit";
import { Btn, Choice, Face, FieldInput, Row, Rows, SidePanel } from "@/components/agenda-v3/kit";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { setAffiliateStudentLicense, setAffiliateStudentPhase, updateAffiliateStudentPhone } from "@/lib/actions/affiliate.actions";
import { TRANSMISSIONS, licenseCategoryShort } from "@/lib/autoscuole/license";
import { formatStudentName, type StudentNameOrder } from "@/lib/autoscuole/student-name-order";
import { cn } from "@/lib/utils";

import type { Student, StudentsBoot } from "./model";
import { PHASE_LABEL, licenseLine } from "./profile-model";
import { CATEGORY_ORDER, FitName, IcoBack, TILE_3D, TileIcon } from "./StudentProfile";
import { LineIcon } from "@/components/ui/line-icon";
import { patchBoot } from "./students-cache";
import p from "./profile.module.css";
import s from "./students.module.css";

type Phase = "PRATICA" | "PATENTATO";
type Sheet = "percorso" | "patente" | "fase" | "contatti";
const PARENT: Partial<Record<Sheet, Sheet>> = { patente: "percorso", fase: "percorso" };

export function AffiliateProfile({
  studentId,
  companyId,
  boot,
  order,
  onBack,
}: {
  studentId: string;
  companyId: string | null;
  boot: StudentsBoot | null;
  order: StudentNameOrder;
  onBack: () => void;
}) {
  const toast = useFeedbackToast();
  const row: Student | null = boot?.students.find((x) => x.id === studentId) ?? null;
  const [sheet, setSheet] = React.useState<Sheet | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [dLicense, setDLicense] = React.useState({ c: "B", t: "manual" });
  const [dPhase, setDPhase] = React.useState<Phase>("PRATICA");
  const [dPhone, setDPhone] = React.useState("");
  // in chiusura il pannello tiene l'ultimo contenuto fino a fine scorrimento
  const last = React.useRef<{ key: string; body: React.ReactNode; footer?: React.ReactNode } | null>(null);

  const patchRow = (patch: Partial<Student>) => {
    if (companyId) patchBoot(companyId, (b) => ({ ...b, students: b.students.map((x) => (x.id === studentId ? { ...x, ...patch } : x)) }));
  };
  const open = (next: Sheet) => {
    if (!row) return;
    if (next === "patente") setDLicense({ c: row.licenseCategory ?? "B", t: row.transmission ?? "manual" });
    if (next === "fase") setDPhase(row.studentPhase === "PATENTATO" ? "PATENTATO" : "PRATICA");
    if (next === "contatti") setDPhone(row.phone ?? "");
    setSheet(next);
  };
  const save = async (run: () => Promise<{ success: boolean; message?: string }>, patch: Partial<Student>, back: Sheet | null) => {
    setBusy(true);
    const r = await run();
    setBusy(false);
    if (!r.success) return void toast.error({ description: r.message ?? "Non è andata. Riprova." });
    patchRow(patch);
    toast.success({ description: r.message ?? "Salvato." });
    setSheet(back);
  };

  if (!row) {
    return (
      <div className={p.page} style={{ display: "block" }}>
        <button type="button" className={p.back} onClick={onBack}>
          <IcoBack />
          Allievi
        </button>
        <div className={s.empty}>
          <b>Allievo non trovato</b>
          <span>Forse il consorzio l&apos;ha tolto dalla tua autoscuola.</span>
        </div>
      </div>
    );
  }

  const name = formatStudentName(row, order) || "Senza nome";
  const phase: Phase = row.studentPhase === "PATENTATO" ? "PATENTATO" : "PRATICA";
  const done = row.summary.completedLessons;
  const license = { licenseCategory: row.licenseCategory ?? null, transmission: row.transmission ?? null };

  const content = (() => {
    const back = sheet && PARENT[sheet] ? <Back onClick={() => setSheet(PARENT[sheet]!)} /> : null;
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
                  "percorso",
                )
              }
            >
              Salva
            </Btn>
          ),
          body: (
            <>
              {back}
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
              onClick={() => void save(() => setAffiliateStudentPhase({ userId: studentId, phase: dPhase }), { studentPhase: dPhase }, "percorso")}
            >
              Salva
            </Btn>
          ),
          body: (
            <>
              {back}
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
              onClick={() => void save(() => updateAffiliateStudentPhone({ userId: studentId, phone: dPhone }), { phone: dPhone.trim() }, null)}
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
      default:
        return null;
    }
  })();
  if (content) last.current = content;
  const shown = content ?? last.current;

  return (
    <>
      <div className={p.page} data-testid="student-profile-v2-affiliate">
        <aside className={p.side}>
          <button type="button" className={p.back} onClick={onBack}>
            <IcoBack />
            Allievi
          </button>
          <div className={p.idc}>
            <div className={p.idLeft}>
              <Face name={name} size={88} className={p.avatar} />
              <FitName text={name} />
              <div className={p.lic}>{licenseLine(license)}</div>
            </div>
            <div className={p.stats}>
              <div className={p.st}>
                <b className={s.num}>{done}</b>
                <span>{done === 1 ? "Guida" : "Guide"}</span>
              </div>
              <div className={p.st}>
                <b>{PHASE_LABEL[phase]}</b>
                <span>Fase</span>
              </div>
            </div>
          </div>
          <div className={p.facts}>
            <div className={p.fact}>
              <LineIcon name="phone" size={22} />
              <span>{row.phone || <span className={p.muted}>Nessun telefono</span>}</span>
            </div>
          </div>
        </aside>
        <div className={p.main}>
          <nav className={p.tabs} aria-label="Scheda allievo">
            <button type="button" className={cn(p.tab, p.tabOn)} aria-current="page">
              Panoramica
            </button>
          </nav>
          <div className={p.tiles}>
            <button type="button" className={p.tile} onClick={() => open("percorso")}>
              <TileIcon src={TILE_3D.percorso} />
              <h3>Percorso</h3>
              <div className={p.tileSub}>
                {licenseLine(license)} · {PHASE_LABEL[phase]}
              </div>
            </button>
            <button type="button" className={p.tile} onClick={() => open("contatti")}>
              <TileIcon src={TILE_3D.contatti} />
              <h3>Contatti</h3>
              <div className={p.tileSub}>{row.phone || "Nessun telefono"}</div>
            </button>
          </div>
        </div>
      </div>
      <SidePanel open={sheet !== null} onClose={() => setSheet(null)} contentKey={shown?.key ?? "none"} footer={shown?.footer}>
        {shown?.body}
      </SidePanel>
    </>
  );
}

