"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import { quizChapterIconSrc } from "@/lib/autoscuole/quiz-chapter-icons";
import { aulaPublicOrigin } from "@/lib/aula/public-url";
import { Button, Sheet, cx } from "@/components/sala-quiz/ui";
import s from "@/components/sala-quiz/sala.module.css";
import a from "../aula.module.css";
import { useAulaBase } from "../base";
import { useWait } from "../useWait";
import { romeTime } from "./api";
import { useLesson } from "./LessonProvider";
import { AULA_BOOKS_ICON } from "./LessonScreens";
import l from "./lesson.module.css";

/**
 * Sala d'attesa della lezione sul proiettore (anteprime 02-v2 e 12-v4): argomento grande con l'icona 3D, QR che
 * ruota ogni 30 s (`/aula-live/<code>?t=<token>`), i nomi di chi entra in dissolvenza. Si richiama durante la
 * lezione con «Mostra QR».
 */

/** «Segnali di pericolo» → «Segnali / di pericolo», come le anteprime: a capo dopo la prima parola. */
function TwoLines({ text }: { text: string }) {
  const i = text.indexOf(" ");
  if (i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <br />
      {text.slice(i + 1)}
    </>
  );
}

export function WaitingRoom() {
  const BASE = useAulaBase();
  const router = useRouter();
  const { lesson, returnTo, setReturnTo, end } = useLesson();
  const [origin, setOrigin] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);
  const wait = useWait();
  // I nomi già in sala al primo disegno entrano a cascata; chi arriva dopo entra da solo.
  const firstNames = useRef<Set<string> | null>(null);

  useEffect(() => setOrigin(aulaPublicOrigin(process.env.NEXT_PUBLIC_SERVER_URL, window.location.origin)), []);

  // Lezione chiusa (da qui o altrove): si torna ad Aula.
  useEffect(() => {
    if (!lesson) router.replace(BASE);
  }, [lesson, router, BASE]);
  if (!lesson) return null;

  if (firstNames.current === null) firstNames.current = new Set(lesson.present.students.map((p) => p.userId));
  const range = `${romeTime(lesson.lessonStartsAt ?? lesson.startedAt ?? Date.now())}–${romeTime(lesson.endsAt ?? Date.now())}`;
  const fromAula = lesson.origin === "aula";
  const topic = lesson.topic;
  const title = topic?.title ?? (fromAula ? "Lezione di teoria" : `Lezione delle ${range.slice(0, 5)}`);
  const head = [topic?.title, fromAula ? `adesso, ${range}` : range, !topic || fromAula ? lesson.instructorName : null]
    .filter(Boolean)
    .join(" · ");
  const icon = (topic && quizChapterIconSrc(topic.number)) || AULA_BOOKS_ICON;
  const url = origin && lesson.qr ? `${origin}/aula-live/${lesson.code}?t=${encodeURIComponent(lesson.qr.token)}` : null;
  const count = lesson.present.count;

  // Il ritorno si azzera dentro la stessa attesa: l'etichetta non cambia sotto i puntini.
  const leave = () => {
    const to = returnTo;
    wait.run("leave", () => {
      setReturnTo(null);
      router.push(to !== null ? `${BASE}${to}` : BASE);
    });
  };

  return (
    <div className={s.root}>
      <div className={a.console}>
        <div className={a.conTop}>
          <div className={cx(a.conTopTitle, s.num)}>
            <b>Lezione</b> · {head}
          </div>
          <Button variant="secondary" size="pill" onClick={() => setClosing(true)}>
            Chiudi la lezione
          </Button>
        </div>

        <main className={cx(a.conMain, s.fade)} style={{ paddingTop: 40 }}>
          <div className={a.joinCols} style={{ gap: 80 }}>
            <div className={l.waitLeft}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className={cx(l.waitIcon, s.enter)} src={icon} alt="" style={{ ["--i" as string]: 0 }} />
              <div style={{ minWidth: 0 }}>
                <h1 className={cx(l.waitTitle, s.enter)} style={{ ["--i" as string]: 1 }}>
                  <TwoLines text={title} />
                </h1>
                <p className={cx(s.callout, a.conLead)} style={{ marginTop: 14 }}>
                  Inquadrate il codice col telefono per entrare.
                </p>
              </div>
            </div>
            <div className={l.qrCol}>
              <div className={cx(a.qrCard, l.qrHug, s.enter)} style={{ ["--i" as string]: 1 }}>
                <div className={l.qrBox}>
                  {url ? <QRCodeSVG value={url} size={250} level="M" marginSize={0} /> : null}
                </div>
              </div>
              {/* Senza fotocamera si scrive il codice nell'app (Tiziano 29/12/2026): ruota col QR, stessa finestra. */}
              <div className={cx(l.pin, s.num)} aria-label={`Codice ${lesson.qr?.pin ?? ""}`}>
                {lesson.qr?.pin ? (
                  <span key={lesson.qr.pin} className={l.pinIn}>
                    {lesson.qr.pin.slice(0, 3)} {lesson.qr.pin.slice(3)}
                  </span>
                ) : null}
              </div>
              <div className={l.qrMeta}>Senza fotocamera, scrivi il codice nell&apos;app. Cambiano ogni 30 secondi.</div>
            </div>
          </div>

          <div className={a.names} style={{ marginTop: 36, paddingTop: 24 }}>
            <h2 className={cx(s.section, s.num)} style={{ fontSize: 26 }}>
              In aula · {count}
            </h2>
            <div className={l.namesGrid} data-scroll-ok>
              {lesson.present.students.map((p, i) => (
                <span
                  key={p.userId}
                  className={l.nameIn}
                  style={{ animationDelay: firstNames.current?.has(p.userId) ? `${Math.min(i, 12) * 60}ms` : "0ms" }}
                >
                  {p.name}
                </span>
              ))}
            </div>
          </div>
        </main>

        <div className={a.conBar}>
          <div className={a.conBarText}>
            {fromAula
              ? `È già in agenda, dalle ${romeTime(lesson.lessonStartsAt ?? lesson.startedAt ?? Date.now())}${lesson.instructorName ? ` con ${lesson.instructorName}` : ""}.`
              : "Chi arriva dopo trova il codice durante la lezione, con «Mostra QR»."}
          </div>
          <Button busy={wait.busy === "leave"} onClick={leave}>{returnTo !== null ? "Torna alla lezione" : "Inizia la lezione"}</Button>
        </div>
      </div>

      <Sheet plain open={closing} onClose={() => setClosing(false)} label="Chiudere la lezione?">
        <h2 className={s.title}>Chiudere la lezione?</h2>
        <p className={s.callout} style={{ marginTop: 12 }}>
          {count
            ? `${count === 1 ? "Chi è entrato resta presente" : `I ${count} entrati restano presenti`}.`
            : "Nessuno è ancora entrato."}
        </p>
        <div style={{ display: "grid", gap: 8, marginTop: 32 }}>
          <Button
            block
            busy={wait.busy === "close"}
            className={l.dark}
            onClick={() =>
              wait.run("close", async () => {
                await end();
                setReturnTo(null);
                router.replace(BASE);
              })
            }
          >
            Chiudi la lezione
          </Button>
          <Button block variant="secondary" onClick={() => setClosing(false)}>
            Continua
          </Button>
        </div>
      </Sheet>
    </div>
  );
}
