"use client";

import React from "react";
import {
  createSalaQuizPairingCode,
  getSalaQuizSettings,
  revokeSalaQuizStation,
} from "@/lib/actions/sala-quiz.actions";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { cn } from "@/lib/utils";

type Station = {
  id: string;
  name: string;
  lastSeenAt: string | null;
  createdAt: string;
  quizzesThisWeek: number;
};

function seenLabel(iso: string | null) {
  if (!iso) return "Mai usata";
  const d = new Date(iso);
  const fmt = (o: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", ...o }).format(d);
  const day = (x: Date) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome" }).format(x);
  const today = day(new Date());
  const yesterday = day(new Date(Date.now() - 86_400_000));
  if (day(d) === today) return `Usata oggi alle ${fmt({ hour: "2-digit", minute: "2-digit" })}`;
  if (day(d) === yesterday) return "Usata ieri";
  return `Usata il ${fmt({ day: "numeric", month: "long" })}`;
}

/**
 * Impostazioni › Sala quiz (REG-975): la pagina pubblica per i PC della sala
 * quiz. Il titolare genera un codice a 6 cifre (15 minuti, una volta sola),
 * lo scrive sul PC e la postazione resta collegata; da qui la vede e la
 * scollega. Vedi docs/features/sala-quiz.md.
 */
export function SalaQuizSettingsPane() {
  const toast = useFeedbackToast();
  const [stations, setStations] = React.useState<Station[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [code, setCode] = React.useState<{ code: string; expiresAt: number } | null>(null);
  const [creating, setCreating] = React.useState(false);
  const [confirming, setConfirming] = React.useState<string | null>(null);
  const [revoking, setRevoking] = React.useState<string | null>(null);
  const [now, setNow] = React.useState(() => Date.now());
  const [origin, setOrigin] = React.useState("");

  const load = React.useCallback(async () => {
    const res = await getSalaQuizSettings();
    if (res.success) {
      setStations(res.data.stations);
      setError(null);
    } else setError(res.message ?? "Impossibile caricare le postazioni.");
  }, []);

  React.useEffect(() => {
    setOrigin(window.location.origin);
    void load();
  }, [load]);

  React.useEffect(() => {
    if (!code) return;
    const t = setInterval(() => {
      setNow(Date.now());
      // Appena il PC si collega, la postazione compare da sola.
      void load();
    }, 5000);
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearInterval(t);
      clearInterval(tick);
    };
  }, [code, load]);

  const url = origin ? `${origin}/sala-quiz` : "";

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

  const revoke = async (id: string) => {
    setRevoking(id);
    const res = await revokeSalaQuizStation({ stationId: id });
    setRevoking(null);
    setConfirming(null);
    if (!res.success) {
      toast.error({ description: res.message ?? "Impossibile scollegare la postazione." });
      return;
    }
    setStations((s) => s?.filter((x) => x.id !== id) ?? null);
    toast.success({ description: "Postazione scollegata." });
  };

  const left = code ? Math.max(0, Math.round((code.expiresAt - now) / 1000)) : 0;

  return (
    <div className="-mt-7" data-testid="sala-quiz-settings-pane">
      <p className="max-w-[680px] text-[15px] leading-[1.5] text-[#6a6a6a]">
        La pagina per i PC della tua sala quiz. Gli allievi si allenano anche senza account; se collegano il
        loro profilo con il codice che arriva sul telefono, ritrovano tutto nell&apos;app.
      </p>

      <div className="mt-[30px] text-base font-semibold text-[#222222]">Indirizzo</div>
      <div className="mt-3.5 flex flex-col gap-3 rounded-[18px] border border-[#ebebeb] p-[18px] sm:flex-row sm:items-center">
        <code className="min-w-0 flex-1 truncate font-sans text-[15px] text-[#222222]">
          {url || <Skeleton className="h-5 w-56" />}
        </code>
        <Button
          variant="secondary"
          size="bare"
          className="h-11 px-[18px] text-[14.5px]"
          disabled={!url}
          onClick={() => {
            void navigator.clipboard?.writeText(url).then(
              () => toast.success({ description: "Indirizzo copiato." }),
              () => toast.error({ description: "Copia non riuscita: selezionalo a mano." }),
            );
          }}
        >
          Copia
        </Button>
      </div>
      <p className="mt-3 max-w-[680px] text-[13px] leading-[1.5] text-[#6a6a6a]">
        Sul PC apri l&apos;indirizzo a schermo intero (F11, o la modalità chiosco del browser): gli allievi vedono
        solo i quiz. Dopo 3 minuti senza nessuno il profilo collegato si chiude da solo.
      </p>

      <div className="mt-[30px] flex items-baseline justify-between text-base font-semibold text-[#222222]">
        Postazioni
        <span className="text-[13px] font-medium text-[#6a6a6a]">
          {stations ? (stations.length === 1 ? "1 collegata" : `${stations.length} collegate`) : ""}
        </span>
      </div>

      <div className="mt-3.5 rounded-[18px] border border-[#ebebeb]">
        {!stations && !error ? (
          <div className="space-y-3 p-[18px]">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-2/3" />
          </div>
        ) : null}
        {error ? <p className="p-[18px] text-[15px] text-[#6a6a6a]">{error}</p> : null}
        {stations?.length === 0 && !code ? (
          <p className="p-[18px] text-[15px] text-[#6a6a6a]">Nessuna postazione collegata.</p>
        ) : null}
        {stations?.map((st, index) => (
          <div
            key={st.id}
            data-testid="sala-quiz-station-row"
            className={cn(
              "flex min-h-16 flex-wrap items-center gap-x-3.5 gap-y-2 px-[18px] py-3",
              index > 0 && "border-t border-[#f0f0f0]",
            )}
          >
            <div className="min-w-0 flex-1">
              <b className="block truncate text-[15px] font-medium text-[#222222]">{st.name}</b>
              <span className="text-[13px] text-[#6a6a6a]">
                {seenLabel(st.lastSeenAt)} ·{" "}
                {st.quizzesThisWeek === 1 ? "1 quiz" : `${st.quizzesThisWeek} quiz`} negli ultimi 7 giorni
              </span>
            </div>
            {confirming === st.id ? (
              <div className="flex gap-2">
                <Button
                  variant="secondary"
                  size="bare"
                  className="h-10 px-4 text-[14px]"
                  onClick={() => setConfirming(null)}
                >
                  Annulla
                </Button>
                <Button
                  variant="destructive"
                  size="bare"
                  className="h-10 px-4 text-[14px]"
                  loading={revoking === st.id}
                  onClick={() => void revoke(st.id)}
                >
                  Scollega
                </Button>
              </div>
            ) : (
              <Button
                variant="secondary"
                size="bare"
                className="h-10 px-4 text-[14px]"
                onClick={() => setConfirming(st.id)}
              >
                Scollega
              </Button>
            )}
          </div>
        ))}

        {code ? (
          <div
            className={cn(
              "rounded-b-[18px] bg-[#fcfcfc] px-[18px] py-5",
              stations && stations.length > 0 ? "border-t border-[#f0f0f0]" : "rounded-t-[18px]",
            )}
            data-testid="sala-quiz-pairing-code"
          >
            <div className="text-[15px] font-medium text-[#222222]">Scrivi questo codice sul PC</div>
            <div className="mt-2 font-sans text-[40px] font-semibold tracking-[0.12em] text-[#111111] tabular-nums">
              {code.code.slice(0, 3)} {code.code.slice(3)}
            </div>
            <div className="mt-1 text-[13px] text-[#6a6a6a] tabular-nums">
              {left > 0
                ? `Vale una volta sola, per altri ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")} minuti.`
                : "Il codice è scaduto: creane un altro."}
            </div>
            <div className="mt-4 flex gap-2">
              <Button
                variant="secondary"
                size="bare"
                className="h-11 px-[18px] text-[14.5px]"
                onClick={() => setCode(null)}
              >
                Fatto
              </Button>
              {left === 0 ? (
                <Button size="bare" className="h-11 px-[18px] text-[14.5px]" loading={creating} onClick={() => void newCode()}>
                  Nuovo codice
                </Button>
              ) : null}
            </div>
          </div>
        ) : stations ? (
          <div
            className={cn(
              "rounded-b-[18px] bg-[#fcfcfc] px-[18px] py-3.5",
              stations.length > 0 ? "border-t border-[#f0f0f0]" : "rounded-t-[18px]",
            )}
          >
            <Button
              size="bare"
              className="h-11 px-[18px] text-[14.5px]"
              loading={creating}
              onClick={() => void newCode()}
              data-testid="sala-quiz-new-code"
            >
              Collega una postazione
            </Button>
          </div>
        ) : null}
      </div>
      <p className="mt-3 max-w-[680px] text-[13px] leading-[1.5] text-[#6a6a6a]">
        Una postazione scollegata torna alla schermata del codice, e chi era collegato lì esce subito.
      </p>
    </div>
  );
}
