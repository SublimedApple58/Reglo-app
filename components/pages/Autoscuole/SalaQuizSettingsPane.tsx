"use client";

import React from "react";
import {
  createSalaQuizPairingCode,
  getSalaQuizSettings,
  regenerateSalaQuizSchede,
  revokeSalaQuizStation,
} from "@/lib/actions/sala-quiz.actions";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { SkBar } from "@/components/ui/skeleton-v2";
import { Btn, Sheet, styles as kit } from "@/components/agenda-v3/kit";
import { Button } from "@/components/ui/button";
import { RowLink, SectionHead } from "@/components/pages/Autoscuole/instructors-v2/shared";
import { FADE, PanelTitle, SettingRow, SettingsSidePanel } from "@/components/pages/Autoscuole/settings-v2/atoms";
import { AddButton } from "@/components/pages/Autoscuole/settings-v2/AddButton";

type Station = {
  id: string;
  name: string;
  lastSeenAt: string | null;
  createdAt: string;
  quizzesThisWeek: number;
};

/** «il 12 dic», «oggi», «ieri». */
function dayLabel(iso: string) {
  const day = (x: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome" }).format(x);
  const d = new Date(iso);
  if (day(d) === day(new Date())) return "oggi";
  if (day(d) === day(new Date(Date.now() - 86_400_000))) return "ieri";
  return `il ${new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", day: "numeric", month: "short" }).format(d).replace(/\.$/, "")}`;
}

/** In tabella: «Oggi», «Ieri», «12 dic». */
const dayCell = (iso: string) => {
  const t = dayLabel(iso).replace(/^il /, "");
  return t.charAt(0).toUpperCase() + t.slice(1);
};

const quizCount = (n: number) => `${n === 1 ? "1 quiz" : `${n} quiz`} negli ultimi 7 giorni`;

/**
 * Impostazioni › Sala quiz v2 (piano 004 fase 9, tavole 06–07; REG-975 per la
 * logica). Card in evidenza con l'indirizzo da aprire sul PC, postazioni in
 * righe di testo («Collega postazione» apre il pannello col codice a 6 cifre,
 * 15 minuti, una volta sola) e schede della sala. Vedi docs/features/sala-quiz.md.
 */
export function SalaQuizSettingsPane() {
  const toast = useFeedbackToast();
  const [stations, setStations] = React.useState<Station[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [origin, setOrigin] = React.useState("");
  const [schede, setSchede] = React.useState<{ canRegenerate: boolean; regeneratedAt: string | null } | null>(null);

  // Pannello «Collega una postazione»: il codice si crea all'apertura.
  const [pairOpen, setPairOpen] = React.useState(false);
  const [code, setCode] = React.useState<{ code: string; expiresAt: number } | null>(null);
  const [creating, setCreating] = React.useState(false);
  const [now, setNow] = React.useState(() => Date.now());

  // Conferme: la postazione resta dopo la chiusura, così il foglio non cambia testo mentre sfuma.
  const [revokeFor, setRevokeFor] = React.useState<Station | null>(null);
  const [revokeOpen, setRevokeOpen] = React.useState(false);
  const [revoking, setRevoking] = React.useState(false);
  const [schedeOpen, setSchedeOpen] = React.useState(false);
  const [regenerating, setRegenerating] = React.useState(false);

  const load = React.useCallback(async () => {
    const res = await getSalaQuizSettings();
    if (res.success) {
      setStations(res.data.stations);
      setSchede({ canRegenerate: res.data.canRegenerateSchede, regeneratedAt: res.data.schedeRegeneratedAt });
      setError(null);
    } else setError(res.message ?? "Impossibile caricare le postazioni.");
  }, []);

  React.useEffect(() => {
    setOrigin(window.location.origin);
    void load();
  }, [load]);

  // Pannello aperto: conto alla rovescia e, appena il PC si collega, la postazione compare da sola.
  React.useEffect(() => {
    if (!pairOpen || !code) return;
    const poll = setInterval(() => void load(), 5000);
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearInterval(poll);
      clearInterval(tick);
    };
  }, [pairOpen, code, load]);

  const url = origin ? `${origin}/sala-quiz` : "";
  // Senza «https://» e «www.»: si legge e si ricopia meglio.
  const displayUrl = url.replace(/^https?:\/\/(www\.)?/, "");

  const newCode = async () => {
    setCreating(true);
    const res = await createSalaQuizPairingCode();
    setCreating(false);
    if (!res.success) {
      toast.error({ description: res.message ?? "Impossibile creare il codice." });
      return;
    }
    setNow(Date.now());
    setCode({ code: res.data.code, expiresAt: Date.parse(res.data.expiresAt) });
  };

  const openPairing = () => {
    setCode(null);
    setPairOpen(true);
    void newCode();
  };

  const revoke = async () => {
    if (!revokeFor) return;
    setRevoking(true);
    const res = await revokeSalaQuizStation({ stationId: revokeFor.id });
    setRevoking(false);
    if (!res.success) {
      toast.error({ description: res.message ?? "Impossibile scollegare la postazione." });
      return;
    }
    const id = revokeFor.id;
    setRevokeOpen(false);
    setStations((s) => s?.filter((x) => x.id !== id) ?? null);
    toast.success({ description: "Postazione scollegata." });
  };

  const regenerateSchede = async () => {
    setRegenerating(true);
    const res = await regenerateSalaQuizSchede();
    setRegenerating(false);
    if (!res.success) {
      toast.error({ description: res.message ?? "Impossibile rigenerare le schede." });
      return;
    }
    setSchedeOpen(false);
    setSchede((x) => (x ? { ...x, regeneratedAt: res.data.regeneratedAt } : x));
    toast.success({ description: "Schede rigenerate." });
  };

  const copy = () => {
    void navigator.clipboard?.writeText(url).then(
      () => toast.success({ description: "Indirizzo copiato." }),
      () => toast.error({ description: "Copia non riuscita: selezionalo a mano." }),
    );
  };

  const left = code ? Math.max(0, Math.round((code.expiresAt - now) / 1000)) : 0;

  return (
    <div data-testid="sala-quiz-settings-pane">
      {/* ── Riga-card del mobile: l'indirizzo da aprire sul PC, con i due comandi veri ── */}
      <div
        data-testid="sala-quiz-address"
        className="mt-2 flex flex-col gap-4 rounded-card bg-white p-3 pr-5 shadow-[var(--shadow-v2-card)] sm:flex-row sm:items-center"
      >
        <span className="flex size-16 shrink-0 items-center justify-center rounded-[14px] bg-[#f7f7f7]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/3d/aula-quiz-classe-3d.png" alt="" width={48} height={48} className="size-12 object-contain" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="min-h-5 truncate text-[16px] font-semibold leading-5 text-ink">
            {url ? <span className={FADE}>{displayUrl}</span> : <SkBar w={220} h={14} className="max-w-full" />}
          </div>
          <div className="mt-0.5 text-[14px] leading-[18px] text-ink-2">Da aprire sul PC della sala, a schermo intero</div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button variant="secondary" size="sm" disabled={!url} onClick={copy}>
            Copia indirizzo
          </Button>
          <Button size="sm" disabled={!url} onClick={() => window.open(url, "_blank", "noopener,noreferrer")}>
            Apri
          </Button>
        </div>
      </div>

      {/* ── Postazioni ── */}
      <section className="mt-12">
        <SectionHead
          title="Postazioni"
          action={
            <AddButton testId="sala-quiz-new-code" disabled={!stations} onClick={openPairing}>
              Collega postazione
            </AddButton>
          }
        />
        {error ? (
          <p className="border-b border-[#ebebeb] py-5 text-[14px] leading-5 text-[#6a6a6a]">{error}</p>
        ) : !stations ? (
          <div aria-busy>
            {[0, 1].map((i) => (
              <div key={i} className="border-b border-[#ebebeb] py-6">
                <SkBar w={64} h={14} />
                <SkBar w={180} h={12} className="mt-2" />
              </div>
            ))}
          </div>
        ) : stations.length === 0 ? (
          <p className={`border-b border-[#ebebeb] py-5 text-[14px] leading-5 text-[#6a6a6a] ${FADE}`}>
            Nessuna postazione collegata.
          </p>
        ) : (
          <div className={FADE}>
            {/* Piano ui/009: sul desktop le postazioni sono una tabella; sul telefono restano righe. */}
            <table className="hidden w-full border-collapse text-left md:table" data-testid="sala-quiz-stations-table">
              <thead>
                <tr className="border-b border-[#ebebeb] text-[14px] leading-[18px] text-[#6a6a6a]">
                  <th className="py-3 pr-4 font-normal">Postazione</th>
                  <th className="py-3 pr-4 font-normal">Quiz in 7 giorni</th>
                  <th className="py-3 pr-4 font-normal">Ultimo uso</th>
                  <th className="py-3 pr-4 font-normal">Collegata</th>
                  <th className="py-3" aria-label="Azioni" />
                </tr>
              </thead>
              <tbody>
                {stations.map((st) => (
                  <tr key={st.id} data-testid="sala-quiz-station-row" className="border-b border-[#ebebeb] text-[16px] leading-5 text-[#222222]">
                    <td className="max-w-[240px] truncate py-4 pr-4">{st.name}</td>
                    <td className="py-4 pr-4 tabular-nums">{st.quizzesThisWeek}</td>
                    <td className="py-4 pr-4">{st.lastSeenAt ? dayCell(st.lastSeenAt) : "Mai"}</td>
                    <td className="py-4 pr-4">{dayCell(st.createdAt)}</td>
                    <td className="py-3 text-right">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          setRevokeFor(st);
                          setRevokeOpen(true);
                        }}
                      >
                        Scollega
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="md:hidden">
            {stations.map((st) => (
              <SettingRow
                key={st.id}
                title={<span className="block truncate">{st.name}</span>}
                sub={quizCount(st.quizzesThisWeek)}
                right={
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setRevokeFor(st);
                      setRevokeOpen(true);
                    }}
                  >
                    Scollega
                  </Button>
                }
              />
            ))}
            </div>
          </div>
        )}
      </section>

      {/* ── Schede ── */}
      {schede?.canRegenerate ? (
        <section className={`mt-12 ${FADE}`}>
          <SectionHead title="Schede" />
          <SettingRow
            testId="sala-quiz-schede"
            title="Schede della sala"
            sub={schede.regeneratedAt ? `Per chi si allena senza profilo · rigenerate ${dayLabel(schede.regeneratedAt)}` : "Per chi si allena senza profilo"}
            right={
              <span data-testid="sala-quiz-schede-regenerate">
                <Button variant="secondary" size="sm" onClick={() => setSchedeOpen(true)}>
                  Rigenera
                </Button>
              </span>
            }
          />
        </section>
      ) : null}

      {/* ── Pannello «Collega una postazione» ── */}
      <SettingsSidePanel
        open={pairOpen}
        onClose={() => setPairOpen(false)}
        contentKey="sala-quiz-pairing"
        footer={
          <Btn variant="primary" size="lg" block onClick={() => setPairOpen(false)} data-testid="sala-quiz-pairing-done">
            Fatto
          </Btn>
        }
      >
        <div data-testid="sala-quiz-pairing-code">
          <div className="mb-6">
            <PanelTitle title="Collega una postazione" />
          </div>
          <div className="text-[16px] leading-5 text-[#222222]">Scrivi questo codice sul PC</div>
          <div className="mb-3 mt-2 h-16 text-[56px] font-semibold leading-[64px] tracking-[2px] text-[#222222] tabular-nums">
            {code ? (
              <span key={code.code} className={FADE}>
                {code.code.slice(0, 3)} {code.code.slice(3)}
              </span>
            ) : (
              <SkBar w={220} h={44} className="mt-2.5" />
            )}
          </div>
          <div className="min-h-5 text-[14px] leading-5 text-[#6a6a6a] tabular-nums">
            {code
              ? left > 0
                ? `Vale una volta sola, per altri ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")} minuti.`
                : "Il codice è scaduto: creane un altro."
              : null}
          </div>
          <div className="mt-6">
            <RowLink onClick={() => void newCode()} busy={creating && code !== null} disabled={creating}>
              Nuovo codice
            </RowLink>
          </div>
        </div>
      </SettingsSidePanel>

      {/* ── Conferme ── */}
      <Sheet open={revokeOpen} onClose={() => !revoking && setRevokeOpen(false)}>
        <h2 className={kit.stitle}>
          Scollegare {revokeFor?.name ?? "la postazione"}?
        </h2>
        <p className={kit.scall}>
          Il PC torna alla schermata del codice e chi era collegato lì esce subito.
        </p>
        <Btn
          variant="primary"
          size="lg"
          block
          style={{ marginTop: 24 }}
          loading={revoking}
          onClick={() => void revoke()}
          data-testid="sala-quiz-revoke-confirm"
        >
          Scollega
        </Btn>
      </Sheet>
      <Sheet open={schedeOpen} onClose={() => !regenerating && setSchedeOpen(false)}>
        <h2 className={kit.stitle}>Rigenerare le schede?</h2>
        <p className={kit.scall}>
          Le schede della sala quiz cambiano domande. Chi ha collegato il profilo continua con le sue.
        </p>
        <Btn
          variant="primary"
          size="lg"
          block
          style={{ marginTop: 24 }}
          loading={regenerating}
          onClick={() => void regenerateSchede()}
          data-testid="sala-quiz-schede-confirm"
        >
          Rigenera
        </Btn>
      </Sheet>
    </div>
  );
}
