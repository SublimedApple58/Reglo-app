"use client";

import React from "react";

import { removePortaleCredentials, savePortaleCredentials } from "@/lib/actions/portale.actions";
import type { PortaleCredentialStatus } from "@/lib/portale/credentials";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { SkBar } from "@/components/ui/skeleton-v2";
import { Btn, FieldInput, Sheet, styles as kit } from "@/components/agenda-v3/kit";
import { RowLink, SectionHead } from "@/components/pages/Autoscuole/instructors-v2/shared";
import { FADE, PanelTitle, SettingRow, SettingsSidePanel } from "@/components/pages/Autoscuole/settings-v2/atoms";

/** «oggi alle 21:04», «ieri alle 9:10», «il 12 dic alle 8:00». */
function when(iso: string) {
  const day = (x: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome" }).format(x);
  const d = new Date(iso);
  const time = new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", hour: "numeric", minute: "2-digit" }).format(d);
  if (day(d) === day(new Date())) return `oggi alle ${time}`;
  if (day(d) === day(new Date(Date.now() - 86_400_000))) return `ieri alle ${time}`;
  const date = new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", day: "numeric", month: "short" })
    .format(d)
    .replace(/\.$/, "");
  return `il ${date} alle ${time}`;
}

function checkLabel(s: PortaleCredentialStatus) {
  if (!s.lastCheckAt) return "Non ancora provato.";
  return s.lastCheckOk
    ? `Entrato ${when(s.lastCheckAt)}.`
    : `Non è entrato ${when(s.lastCheckAt)}${s.lastCheckError ? `: ${s.lastCheckError}` : "."}`;
}

const FIELD_LABEL = "mb-2 block text-[14px] leading-[18px] text-[#222222]";

/**
 * Impostazioni › Portale dell'Automobilista (REG-882, piano gestionale 011
 * passo 1). Il titolare inserisce utente, password e PIN del Portale: si
 * salvano cifrati e da qui non tornano più (si vede solo lo stato). Reglo li usa
 * per leggere, mai per scrivere. Solo a modulo Gestionale acceso.
 */
export function PortaleSettingsPane() {
  const toast = useFeedbackToast();
  const [status, setStatus] = React.useState<PortaleCredentialStatus | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const [editOpen, setEditOpen] = React.useState(false);
  const [username, setUsername] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [pin, setPin] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  const [removeOpen, setRemoveOpen] = React.useState(false);
  const [removing, setRemoving] = React.useState(false);

  React.useEffect(() => {
    let alive = true;
    fetch("/api/autoscuole/portale", { cache: "no-store" })
      .then(async (res) => {
        const body = await res.json().catch(() => null);
        if (!alive) return;
        if (res.ok && body?.data) setStatus(body.data);
        else setError(body?.error ?? "Impossibile caricare il collegamento.");
      })
      .catch(() => alive && setError("Impossibile caricare il collegamento."));
    return () => {
      alive = false;
    };
  }, []);

  const configured = Boolean(status?.configured);

  const openEdit = () => {
    setUsername(status?.username ?? "");
    setPassword("");
    setPin("");
    setEditOpen(true);
  };

  // Su credenziali già salvate password e PIN vuoti = restano quelli di prima.
  // «Salva» spento finché non cambia niente.
  const changed = username.trim() !== (status?.username ?? "") || password.length > 0 || pin.length > 0;
  const canSave = username.trim().length > 0 && (configured || password.length > 0) && changed && !saving;

  const save = async () => {
    setSaving(true);
    const res = await savePortaleCredentials({
      username,
      password,
      pin: configured && !pin ? undefined : pin,
    });
    setSaving(false);
    if (!res.success) {
      toast.error({ description: res.message });
      return;
    }
    setPassword("");
    setPin("");
    setStatus(res.data);
    setEditOpen(false);
    toast.success({ description: "Credenziali salvate." });
  };

  const remove = async () => {
    setRemoving(true);
    const res = await removePortaleCredentials();
    setRemoving(false);
    if (!res.success) {
      toast.error({ description: res.message });
      return;
    }
    setStatus(res.data);
    setRemoveOpen(false);
    toast.success({ description: "Credenziali tolte." });
  };

  return (
    // Fuori da `.root` dell'Agenda i token del kit non ci sono: il bottone nero li vuole.
    <div data-testid="portale-settings-pane" style={{ "--ink": "#222222", "--fill": "#f2f2f2", "--r": "var(--radius)" } as React.CSSProperties}>
      {error ? (
        <p className="mt-2 border-b border-[#ebebeb] py-5 text-[14px] leading-5 text-[#6a6a6a]">{error}</p>
      ) : !status ? (
        <div aria-busy className="mt-2 rounded-[var(--radius)] border border-[rgba(0,0,0,0.04)] p-7">
          <SkBar w={96} h={96} />
          <SkBar w={260} h={18} className="mt-5 max-w-full" />
          <SkBar w={200} h={12} className="mt-2" />
        </div>
      ) : !configured ? (
        /* ── Card in evidenza: ancora da collegare ── */
        <div
          data-testid="portale-connect-card"
          className={`mt-2 flex flex-col gap-5 rounded-[var(--radius)] border border-[rgba(0,0,0,0.04)] bg-white p-6 shadow-[0_6px_16px_rgba(0,0,0,0.12)] sm:flex-row sm:items-center sm:gap-7 sm:p-7 ${FADE}`}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/3d/chiave-3d.png" alt="" width={96} height={96} className="size-24 shrink-0 object-contain" />
          <div className="min-w-0 flex-1">
            <div className="text-[22px] font-medium leading-7 tracking-[-0.3px] text-[#222222]">
              Collega il Portale dell&apos;Automobilista
            </div>
            <div className="mt-1.5 text-[14px] leading-[18px] text-[#6a6a6a]">
              Reglo legge le pratiche con le tue credenziali. Non scrive niente.
            </div>
          </div>
          <Btn variant="primary" size="lg" onClick={openEdit} data-testid="portale-connect">
            Inserisci credenziali
          </Btn>
        </div>
      ) : (
        /* ── Collegato ── */
        <section className={`mt-2 ${FADE}`}>
          <SectionHead title="Accesso" />
          <SettingRow
            testId="portale-credentials-row"
            title={<span className="block truncate">{status.username}</span>}
            sub={`Password${status.hasPin ? " e PIN" : ""} salvati ${when(status.updatedAt!)}.`}
            right={<RowLink onClick={openEdit}>Modifica</RowLink>}
          />
          <SettingRow testId="portale-last-check" title="Ultimo accesso" sub={checkLabel(status)} />
          <div className="pt-6">
            <RowLink onClick={() => setRemoveOpen(true)}>Togli le credenziali</RowLink>
          </div>
        </section>
      )}

      {/* ── Pannello credenziali ── */}
      <SettingsSidePanel
        open={editOpen}
        onClose={() => !saving && setEditOpen(false)}
        contentKey="portale-credentials"
        footer={
          <Btn
            variant="primary"
            size="lg"
            block
            disabled={!canSave}
            loading={saving}
            onClick={() => void save()}
            data-testid="portale-save"
          >
            Salva
          </Btn>
        }
      >
        <form
          autoComplete="off"
          onSubmit={(e) => {
            e.preventDefault();
            if (canSave) void save();
          }}
        >
          <div className="mb-6">
            <PanelTitle
              title="Portale dell'Automobilista"
              sub="Le stesse credenziali con cui entri sul Portale. Restano cifrate e non si rivedono."
            />
          </div>
          <label className={FIELD_LABEL} htmlFor="portale-username">
            Nome utente
          </label>
          <FieldInput
            id="portale-username"
            value={username}
            maxLength={30}
            autoComplete="off"
            spellCheck={false}
            autoCapitalize="none"
            onChange={(e) => setUsername(e.target.value)}
            data-testid="portale-username"
          />
          <label className={`${FIELD_LABEL} mt-5`} htmlFor="portale-password">
            Password
          </label>
          <FieldInput
            id="portale-password"
            type="password"
            value={password}
            maxLength={15}
            autoComplete="new-password"
            placeholder={configured ? "Lascia vuoto per tenere quella salvata" : undefined}
            onChange={(e) => setPassword(e.target.value)}
            data-testid="portale-password"
          />
          <label className={`${FIELD_LABEL} mt-5`} htmlFor="portale-pin">
            PIN
          </label>
          <FieldInput
            id="portale-pin"
            type="password"
            value={pin}
            maxLength={16}
            autoComplete="new-password"
            placeholder={configured && status?.hasPin ? "Lascia vuoto per tenere quello salvato" : "Se il Portale te l'ha dato"}
            onChange={(e) => setPin(e.target.value)}
            data-testid="portale-pin"
          />
          {/* invio con Enter */}
          <button type="submit" hidden aria-hidden tabIndex={-1} />
        </form>
      </SettingsSidePanel>

      {/* ── Conferma ── */}
      <Sheet open={removeOpen} onClose={() => !removing && setRemoveOpen(false)}>
        <h2 className={kit.stitle}>Togliere le credenziali?</h2>
        <p className={kit.scall}>Reglo smette di leggere dal Portale finché non le inserisci di nuovo.</p>
        <Btn
          variant="primary"
          size="lg"
          block
          style={{ marginTop: 24 }}
          loading={removing}
          onClick={() => void remove()}
          data-testid="portale-remove-confirm"
        >
          Togli
        </Btn>
      </Sheet>
    </div>
  );
}
