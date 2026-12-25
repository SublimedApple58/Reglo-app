"use client";

/**
 * Allievi v2 — fogli della lista nel pannello unico (piano 003, fase 6;
 * anteprime l-nuovo, l-benvenuto, l-chiave, l-ex):
 * - «Nuovo allievo» e, dopo, il benvenuto WhatsApp (solo titolare, con il telefono);
 *   la consorziata senza Reglo crea solo l'anagrafica (`createAffiliateStudent`);
 * - «Chiave di accesso» (oggi `InviteCodeDialog`): codice, codici per sede, QR;
 * - «Ex allievo» (oggi `FormerStudentPanel`): saldo, anagrafica rimasta, storico
 *   guide con il pagamento, nome da assegnare.
 *
 * Ogni hook restituisce il contenuto del pannello `{ key, body, footer }`: il
 * pannello è uno solo (`SidePanel` del kit) e cambia solo quello che c'è dentro.
 */

import * as React from "react";
import { buttonVariants } from "@/components/ui/button";
import { useRouter } from "next/navigation";
import { useLocale } from "next-intl";

import { Back, PickList } from "@/components/agenda-v3/panel-kit";
import { Btn, Check, Choice, Face, FieldInput, IcoChev, Row, Rows, styles as kit } from "@/components/agenda-v3/kit";
import { useWhatsAppWelcomeContext } from "@/components/pages/Autoscuole/StudentWhatsAppButton";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { SkBar } from "@/components/ui/skeleton-v2";
import { Icon3D } from "@/components/ui/v2/icon-3d";
import { createAffiliateStudent } from "@/lib/actions/affiliate.actions";
import { getCompanyInviteCode, setManualPaymentStatus } from "@/lib/actions/autoscuole.actions";
import {
  assignFormerStudentName,
  getAutoscuolaFormerStudentDetail,
  type FormerStudentDetail,
  type FormerStudentLesson,
} from "@/lib/actions/autoscuole-former-students.actions";
import { getLocationInviteCodes, type LocationInviteCode } from "@/lib/actions/autoscuole-location-invites.actions";
import { createCompanyUser } from "@/lib/actions/user.actions";
import { FORMER_STUDENT_NAME_MAX_LENGTH, FORMER_STUDENT_REASON_LABELS } from "@/lib/autoscuole/former-students";
import { LICENSE_CATEGORIES, TRANSMISSIONS, licenseCategoryShort } from "@/lib/autoscuole/license";
import { isQualification, pathLabel } from "@/lib/autoscuole/license-paths";
import { formatStudentName, type StudentNameOrder } from "@/lib/autoscuole/student-name-order";
import { buildWhatsAppLink, licenseCategoryWithArticle, renderWelcomeMessage } from "@/lib/autoscuole/whatsapp-welcome";
import { normalizeLoginPhone } from "@/lib/users/login-phone";
import { LessonItem } from "@/components/ui/v2/lesson-item";
import { cn } from "@/lib/utils";

import type { StudentsBoot } from "./model";
import p from "./profile.module.css";
import s from "./students.module.css";

const renderWelcome = (
  wa: { template: string; staffName: string; companyName: string },
  st: { firstName: string; lastName: string; licenseCategory: string },
) =>
  renderWelcomeMessage(wa.template, {
    nome: st.firstName,
    cognome: st.lastName,
    staff: wa.staffName,
    autoscuola: wa.companyName,
    categoria: licenseCategoryWithArticle(st.licenseCategory),
    scuola: null,
  });

export type Sheet = { key: string; body: React.ReactNode; footer?: React.ReactNode };

const MONTHS = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
const dayMonth = (iso: string | null) => {
  if (!iso) return "—";
  const d = new Date(iso);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
};
export const dayMonthYear = (iso: string | null) => {
  if (!iso) return "—";
  const d = new Date(iso);
  const y = d.getFullYear();
  return y === new Date().getFullYear() ? dayMonth(iso) : `${dayMonth(iso)} ${y}`;
};

/** `+393331234567` → `+39 333 123 4567`: come l'allievo vedrà il suo numero di accesso. */
const formatLoginPhone = (e164: string) =>
  e164.startsWith("+39") && e164.length >= 12 ? `+39 ${e164.slice(3, 6)} ${e164.slice(6, 9)} ${e164.slice(9)}` : e164;

/* ══ Nuovo allievo ═════════════════════════════════════════════════════════ */

type Phase = "AWAITING" | "TEORIA" | "PRATICA";
type Step = "form" | "fase" | "istruttore" | "patente" | "welcome";
type Draft = {
  first: string;
  last: string;
  login: "phone" | "email";
  phone: string;
  consent: boolean;
  email: string;
  password: string;
  license: string;
  transmission: string;
  phase: Phase;
  instructorId: string | null;
};

/** Le patenti che si scelgono quasi sempre: le altre in una vista a parte. */
const COMMON = ["AM", "A1", "A2", "A", "B"];
const PHASE_LABEL: Record<Phase, string> = { AWAITING: "In attesa", TEORIA: "Teoria", PRATICA: "Pratica" };

export function useNewStudent({
  open,
  boot,
  affiliate,
  canWelcome,
  companyId,
  order,
  onClose,
  onCreated,
}: {
  open: boolean;
  boot: StudentsBoot | null;
  /** Consorziata senza Reglo: solo anagrafica, niente accesso all'app (REG-429/464). */
  affiliate: boolean;
  /** Titolare: dopo, il benvenuto WhatsApp (REG-767). */
  canWelcome: boolean;
  companyId: string | null;
  order: StudentNameOrder;
  onClose: () => void;
  onCreated: () => void;
}): Sheet | null {
  const toast = useFeedbackToast();
  const quiz = boot?.quiz ?? null;
  const theory = !affiliate && Boolean(quiz?.phasesEnabled.includes("TEORIA"));
  const autonomous = React.useMemo(() => (affiliate ? [] : (boot?.instructors ?? []).filter((i) => i.autonomousMode)), [affiliate, boot?.instructors]);
  const wa = useWhatsAppWelcomeContext(open && canWelcome && !affiliate);

  // stessa fase di partenza di chi si registra dall'app (REG-815): teoria senza posti → In attesa
  const startPhase = React.useCallback((): Phase => {
    if (!theory || !quiz) return "PRATICA";
    if (quiz.signupStartPhase === "TEORIA" && quiz.available <= 0) return "AWAITING";
    return quiz.signupStartPhase;
  }, [theory, quiz]);
  const fresh = React.useCallback(
    (): Draft => ({
      first: "",
      last: "",
      login: "phone",
      phone: "",
      consent: true,
      email: "",
      password: "",
      license: boot?.settings?.defaultLicense ?? "B",
      transmission: boot?.settings?.defaultTransmission ?? "manual",
      phase: startPhase(),
      instructorId: null,
    }),
    [boot?.settings?.defaultLicense, boot?.settings?.defaultTransmission, startPhase],
  );
  const [d, setD] = React.useState<Draft>(fresh);
  const [step, setStep] = React.useState<Step>("form");
  const [saving, setSaving] = React.useState(false);
  const [created, setCreated] = React.useState<{ first: string; last: string; phone: string; license: string } | null>(null);
  const firstRef = React.useRef<HTMLInputElement>(null);

  // ogni apertura riparte da capo
  const wasOpen = React.useRef(false);
  React.useEffect(() => {
    if (open && !wasOpen.current) {
      setD(fresh());
      setStep("form");
      setCreated(null);
      window.setTimeout(() => firstRef.current?.focus(), 240);
    }
    wasOpen.current = open;
  }, [open, fresh]);

  const set = (patch: Partial<Draft>) => setD((x) => ({ ...x, ...patch }));
  const phone = d.phone.trim();
  const loginPhone = phone ? normalizeLoginPhone(phone) : null;
  const withPhone = affiliate || d.login === "phone";
  const valid =
    d.first.trim() !== "" &&
    d.last.trim() !== "" &&
    (affiliate ? phone.length >= 5 : withPhone ? Boolean(loginPhone) : d.email.trim() !== "" && d.password.length >= 6);
  const qualification = isQualification(d.license);
  const instructorName = d.instructorId ? autonomous.find((i) => i.id === d.instructorId)?.name ?? null : null;

  const submit = async () => {
    if (!valid || saving || !companyId) return;
    const first = d.first.trim();
    const last = d.last.trim();
    const shown = formatStudentName({ firstName: first, lastName: last }, order);
    setSaving(true);
    if (affiliate) {
      const r = await createAffiliateStudent({ firstName: first, lastName: last, phone, whatsappConsent: d.consent, licenseCategory: d.license, transmission: d.transmission });
      setSaving(false);
      if (!r.success) return void toast.error({ description: r.message ?? "Non è andata. Riprova." });
      toast.success({ description: `${shown} è registrato presso il consorzio con la tua autoscuola.` });
      onCreated();
      onClose();
      return;
    }
    const r = await createCompanyUser({
      companyId,
      name: `${first} ${last}`,
      ...(withPhone ? { phone, loginWithPhone: true, whatsappConsent: d.consent } : { email: d.email.trim(), password: d.password }),
      autoscuolaRole: "STUDENT",
      licenseCategory: d.license,
      transmission: qualification ? "manual" : d.transmission,
      assignedInstructorId: d.instructorId,
      studentPhase: d.phase,
    });
    setSaving(false);
    if (!r.success) return void toast.error({ description: r.message ?? "Non è andata. Riprova." });
    onCreated();
    toast.success({
      description: withPhone
        ? `${shown} entra nell'app da «Primo accesso» con il numero ${formatLoginPhone(loginPhone ?? phone)}.`
        : `${shown} entra nell'app con la sua email.`,
    });
    // il benvenuto solo se il titolare può mandarlo (il server non dice di no)
    if (withPhone && canWelcome && wa !== null && (wa === undefined || wa.allowed)) {
      setCreated({ first, last, phone, license: d.license });
      setStep("welcome");
      return;
    }
    onClose();
  };

  if (!open) return null;

  /* ── benvenuto (anteprima l-benvenuto) ── */
  if (step === "welcome" && created) {
    const name = formatStudentName({ firstName: created.first, lastName: created.last }, order);
    const text = wa && wa.allowed ? renderWelcome(wa, { firstName: created.first, lastName: created.last, licenseCategory: created.license }) : "";
    const link = buildWhatsAppLink(created.phone, text);
    return {
      key: "new-welcome",
      footer: (
        <div className={s.pfRow}>
          <Btn variant="secondary" size="lg" style={{ flex: "0 0 auto" }} onClick={onClose}>
            Più tardi
          </Btn>
          {link.state === "ready" ? (
            <a
              className={buttonVariants()}
              style={{ flex: 1, textDecoration: "none" }}
              href={link.href}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => window.setTimeout(onClose, 300)}
            >
              Apri WhatsApp
            </a>
          ) : (
            <Btn variant="primary" size="lg" disabled>
              Apri WhatsApp
            </Btn>
          )}
        </div>
      ),
      body: (
        <>
          <Face name={name} size={64} className={s.sheetFace} />
          <div className={s.ptitle}>{name} è dentro</div>
          <p className={s.plead}>Mandagli il benvenuto: il messaggio ha il link per entrare nell&apos;app.</p>
          {text ? <div className={p.msg}>{text}</div> : <SkBar w="100%" h={88} />}
        </>
      ),
    };
  }

  const footer = (
    <Btn variant="primary" size="lg" block disabled={!valid} loading={saving} onClick={() => void submit()}>
      Aggiungi allievo
    </Btn>
  );

  /* ── viste a parte ── */
  if (step === "fase") {
    const noSeats = (quiz?.available ?? 0) <= 0;
    return {
      key: "new-fase",
      footer,
      body: (
        <>
          <Back onClick={() => setStep("form")} />
          <div className={s.ptitle}>Parte da</div>
          <Choice
            value={d.phase}
            onChange={(phase) => {
              if (phase === "TEORIA" && noSeats) return;
              set({ phase });
              setStep("form");
            }}
            options={[
              { value: "AWAITING", label: "In attesa", sub: "Aspetta la licenza quiz" },
              { value: "TEORIA", label: "Teoria", sub: noSeats ? "Licenze quiz esaurite" : `Usa una licenza quiz · ne restano ${quiz?.available ?? 0}` },
              { value: "PRATICA", label: "Pratica", sub: "Foglio rosa: prenota le guide" },
            ]}
          />
        </>
      ),
    };
  }
  if (step === "istruttore") {
    return {
      key: "new-istruttore",
      footer,
      body: (
        <>
          <Back onClick={() => setStep("form")} />
          <div className={s.ptitle}>Istruttore</div>
          <p className={s.plead}>Prenota solo con lui.</p>
          <PickList<string | null>
            items={[{ value: null, label: "Nessuno", sub: "Tutti gli istruttori" }, ...autonomous.map((i) => ({ value: i.id, label: i.name, face: true }))]}
            value={d.instructorId}
            onPick={(instructorId) => {
              set({ instructorId });
              setStep("form");
            }}
          />
        </>
      ),
    };
  }
  if (step === "patente") {
    return {
      key: "new-patente",
      footer,
      body: (
        <>
          <Back onClick={() => setStep("form")} />
          <div className={s.ptitle}>Patente</div>
          <PickList<string>
            items={LICENSE_CATEGORIES.map((c) => ({ value: c, label: licenseCategoryShort(c) }))}
            value={d.license}
            onPick={(license) => {
              set({ license });
              setStep("form");
            }}
          />
        </>
      ),
    };
  }

  /* ── il modulo (anteprima l-nuovo) ── */
  const chips = COMMON.includes(d.license) ? COMMON : [...COMMON, d.license];
  const phoneHint = !phone
    ? affiliate
      ? "Non entra nell'app: resta registrato presso il consorzio."
      : canWelcome
        ? "Poi gli mandi su WhatsApp il link per entrare nell'app."
        : "Lo scrive in «Primo accesso» nell'app."
    : affiliate
      ? null
      : loginPhone
        ? `Entrerà con ${formatLoginPhone(loginPhone)}`
        : "Numero non valido: controlla le cifre o aggiungi il prefisso.";
  const plus = !/^(\+|00)/.test(phone);
  return {
    key: "new",
    footer,
    body: (
      <>
        <div className={s.ptitle}>Nuovo allievo</div>
        <div className={s.grid2}>
          <FieldInput ref={firstRef} placeholder="Nome" autoComplete="off" value={d.first} onChange={(e) => set({ first: e.target.value })} />
          <FieldInput placeholder="Cognome" autoComplete="off" value={d.last} onChange={(e) => set({ last: e.target.value })} />
        </div>

        {affiliate ? (
          <div className={s.lbl}>Telefono</div>
        ) : (
          <>
            <div className={s.lbl}>Accede con</div>
            <SegmentedControl
              fluid
              value={d.login}
              onChange={(login) => set({ login })}
              options={[
                { value: "phone", label: "Telefono" },
                { value: "email", label: "Email" },
              ]}
            />
          </>
        )}
        {withPhone ? (
          <div className={cn(!affiliate && s.mt12)}>
            <FieldInput
              type="tel"
              inputMode="tel"
              autoComplete="off"
              placeholder="Numero di cellulare"
              value={d.phone}
              icon={plus ? <span className={s.prefix}>+39</span> : undefined}
              onChange={(e) => set({ phone: e.target.value })}
            />
            {phoneHint && <p className={cn(p.hint, s.hintSm, phone && !affiliate && !loginPhone && s.hintBad)}>{phoneHint}</p>}
            <div className={s.mt12} />
            <Check checked={d.consent} onChange={(consent) => set({ consent })}>
              Avvisi delle guide su WhatsApp
              <small className={kit.small}>L&apos;allievo è d&apos;accordo. Può smettere rispondendo STOP.</small>
            </Check>
          </div>
        ) : (
          <div className={cn(s.mt12, s.stack)}>
            <FieldInput type="email" autoComplete="off" placeholder="Email" value={d.email} onChange={(e) => set({ email: e.target.value })} />
            <FieldInput
              type="password"
              autoComplete="new-password"
              placeholder="Password, almeno 6 caratteri"
              value={d.password}
              onChange={(e) => set({ password: e.target.value })}
            />
          </div>
        )}

        <div className={s.lbl}>Patente</div>
        <div className={s.chips}>
          {chips.map((c) => (
            <button key={c} type="button" aria-pressed={d.license === c} className={cn(s.chip, d.license === c && s.chipOn)} onClick={() => set({ license: c })}>
              {licenseCategoryShort(c)}
            </button>
          ))}
          <button type="button" className={s.chip} onClick={() => setStep("patente")}>
            Altre
          </button>
        </div>
        {!qualification && (
          <div className={s.mt12}>
            <SegmentedControl
              fluid
              value={d.transmission}
              onChange={(transmission) => set({ transmission })}
              options={TRANSMISSIONS.map((t) => ({ value: t, label: t === "manual" ? "Manuale" : "Automatico" }))}
            />
          </div>
        )}

        {(theory || autonomous.length > 0) && (
          <div className={s.mt12}>
            <Rows>
              {theory && (
                <Row k="Parte da" onClick={() => setStep("fase")}>
                  {PHASE_LABEL[d.phase]}
                </Row>
              )}
              {autonomous.length > 0 && (
                <Row k="Istruttore" onClick={() => setStep("istruttore")}>
                  {instructorName ?? "Nessuno"}
                </Row>
              )}
            </Rows>
          </div>
        )}
      </>
    ),
  };
}

/* ══ Chiave di accesso ═════════════════════════════════════════════════════ */

const QR_PDF_HREF = "/file/reglo-scarica-app.pdf";
const QR_PDF_NAME = "Reglo - Scarica l'app.pdf";

type InviteData = { code: string | null; locations: LocationInviteCode[] | null };
let inviteCache: InviteData | null = null;
let invitePromise: Promise<InviteData> | null = null;

/** Al primo «···» della lista: il foglio si apre già pieno. */
export function prefetchInvite() {
  if (inviteCache || invitePromise) return invitePromise;
  invitePromise = Promise.all([getCompanyInviteCode(), getLocationInviteCodes()]).then(([c, l]) => {
    const data: InviteData = {
      code: c.success ? c.data ?? null : null,
      locations: l.success && l.data?.enabled ? l.data.locations : null,
    };
    if (data.code) inviteCache = data;
    invitePromise = null;
    return data;
  });
  return invitePromise;
}

export function useInvite({ open, boot }: { open: boolean; boot: StudentsBoot | null }): Sheet | null {
  const router = useRouter();
  const locale = useLocale();
  const [data, setData] = React.useState<InviteData | null>(inviteCache);
  const [copied, setCopied] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!open || inviteCache) {
      if (inviteCache) setData(inviteCache);
      return;
    }
    let alive = true;
    void prefetchInvite()?.then((x) => alive && setData(x));
    return () => {
      alive = false;
    };
  }, [open]);
  const copy = (code: string) => {
    void navigator.clipboard.writeText(code).catch(() => undefined);
    setCopied(code);
    window.setTimeout(() => setCopied((c) => (c === code ? null : c)), 1600);
  };
  if (!open) return null;
  const code = data?.code ?? null;
  const locations = data?.locations ?? [];
  const instructorKeys = (boot?.instructors ?? []).filter((i) => i.autonomousMode && i.inviteCode).length;
  return {
    key: "invite",
    footer: (
      <a className={cn(buttonVariants({ size: "lg" }), "w-full")} style={{ textDecoration: "none" }} href={QR_PDF_HREF} download={QR_PDF_NAME}>
        Scarica i QR in PDF
      </a>
    ),
    body: (
      <>
        <div className={s.ptitle}>Chiave di accesso</div>
        <p className={s.plead}>Chi la scrive nell&apos;app si iscrive alla tua autoscuola.</p>
        {/* la protagonista: il codice. Tutto il resto scende a righe calme. */}
        <div className={s.keyCard}>
          <Icon3D name="chiavi" size={72} />
          <div className={s.keyCodeBox} data-testid="invite-code-value">
            {code ? <b className={cn(s.keyCode, s.fadeIn)}>{code}</b> : <SkBar w={180} h={40} />}
          </div>
          <Btn variant="secondary" size="lg" className={s.keyCopy} disabled={!code} onClick={() => code && copy(code)}>
            {copied && copied === code ? "Copiato" : "Copia"}
          </Btn>
        </div>
        {locations.length > 0 && (
          <section className={s.keySec}>
            <h3>Per sede</h3>
            <p>Chi la usa vede solo le disponibilità di quella sede.</p>
            {locations.map((l) => (
              <button
                key={l.id}
                type="button"
                className={cn(s.keyRow, "v2-row")}
                disabled={!l.code}
                onClick={() => l.code && copy(l.code)}
                aria-label={`Copia il codice di ${l.name}`}
              >
                <span className={s.keyName}>
                  {l.name}
                  {l.address && <small>{l.address}</small>}
                </span>
                <span className={s.keyRowCode}>{copied && copied === l.code ? "Copiato" : l.code}</span>
              </button>
            ))}
          </section>
        )}
        {instructorKeys > 0 && (
          <button
            type="button"
            className={cn(s.keyRow, "v2-row", locations.length === 0 && s.mt20)}
            onClick={() => router.push(`/${locale}/user/autoscuole?tab=settings&pane=instructors`)}
          >
            <span className={s.keyName}>
              Chiavi degli istruttori
              <small>{instructorKeys === 1 ? "1 istruttore" : `${instructorKeys} istruttori`}</small>
            </span>
            <IcoChev />
          </button>
        )}
        <p className={s.legal}>La custodisce l&apos;autoscuola: Reglo non risponde di usi impropri. Se qualcuno entra senza permesso, scrivici.</p>
      </>
    ),
  };
}
