"use client";

/* eslint-disable @next/next/no-img-element */

import * as React from "react";
import { motion } from "motion/react";

import { StudentAvatar } from "@/components/pages/Autoscuole/student-detail-ui";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { SkList, SkText } from "@/components/ui/skeleton-v2";
import { DataBody, DataList, DataRow, DataSection } from "@/components/ui/v2/data";
import type { FascicoloTodo, TodoPerson } from "@/lib/autoscuole/fascicolo/todo";
import { formatStudentName, type StudentNameOrder } from "@/lib/autoscuole/student-name-order";
import { cn } from "@/lib/utils";

import { BlockAppDialog } from "./BlockAppDialog";
import { fascicoloButtonClass } from "./fascicolo-ui";

const EASE = [0.33, 1, 0.68, 1] as const;

/**
 * REG-868 — «Da fare oggi» nella pagina Allievi (anteprime w04 da desktop,
 * w05 a 390 px). In alto, UNA card: i fascicoli completi che aspettano solo il
 * via (REG-866). Sotto, righe calme: cosa c'è da guardare e cosa scade.
 *
 * In fondo, a parte, le voci rimandate agli allievi («Chiedi di rifare»): non
 * sono da fare oggi, ma la segreteria vede chi sta aspettando e da quanto.
 *
 * «Pronte per la Motorizzazione» arriva con REG-916 e non è qui.
 */
export function FascicoloTodoList({
  todo,
  error,
  nameOrder,
  onRetry,
  onOpenStudent,
  onGiveGo,
  onChanged,
}: {
  /** `null` finché carica. */
  todo: FascicoloTodo | null;
  error?: string | null;
  nameOrder: StudentNameOrder;
  onRetry: () => void;
  /** Apre il dettaglio dell'allievo sulla scheda «Fascicolo». */
  onOpenStudent: (studentId: string) => void;
  /** Apre il via per questi allievi (solo i fascicoli completi: REG-981). */
  onGiveGo: (students: TodoPerson[]) => void;
  /** Dopo «Blocca app»: chi sta sopra rilegge elenco e conteggi. */
  onChanged: () => void;
}) {
  const [blocking, setBlocking] = React.useState<TodoPerson | null>(null);
  if (!todo) {
    if (error) {
      return (
        <div className="flex max-w-[860px] flex-col items-start gap-4" data-testid="fascicolo-todo-error">
          <p className="text-[15px] font-medium text-[#6a6a6a]">{error}</p>
          <Button type="button" variant="secondary" size="bare" className={fascicoloButtonClass} onClick={onRetry}>
            Riprova
          </Button>
        </div>
      );
    }
    return <TodoSkeleton />;
  }

  const { ready, notReady, toReview, expiring, sentBack } = todo;
  const nameOf = (person: TodoPerson) => formatStudentName(person, nameOrder) || person.name;
  const avatar = (person: TodoPerson) => (
    <StudentAvatar student={{ id: person.studentId, firstName: person.firstName, lastName: person.lastName }} size={48} nameOrder={nameOrder} />
  );
  const empty = todo.count === 0 && sentBack.length === 0 && notReady.length === 0;

  return (
    <motion.div
      data-testid="fascicolo-todo"
      className="max-w-[860px]"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.24, ease: EASE }}
    >
      {ready.length > 0 ? (
        <div data-testid="fascicolo-todo-ready" className="rounded-card bg-white p-5 shadow-[var(--shadow-v2-card)] sm:p-[22px]">
          <div className="flex flex-col gap-[18px] sm:flex-row sm:items-center sm:gap-[22px]">
            <div className="flex min-w-0 flex-1 items-center gap-4 sm:gap-[22px]">
              <img
                src="/images/3d/cartellina.png"
                alt=""
                width={72}
                height={72}
                className="size-14 shrink-0 object-contain sm:size-[72px]"
              />
              <div className="min-w-0 flex-1">
                <p className="text-[19px] font-semibold leading-[1.25] tracking-[-0.3px] text-[#222222] sm:text-[22px] sm:tracking-[-0.4px]">
                  {ready.length === 1 ? "Un fascicolo completo" : `${ready.length} fascicoli completi`}
                </p>
                <p className="mt-0.5 text-[14px] font-medium text-[#6a6a6a] sm:mt-[3px] sm:text-[14.5px]">
                  <span className="hidden sm:inline">Dati e documenti controllati. </span>Manca solo il tuo via.
                </p>
                <div className="mt-3.5 hidden sm:flex">
                  {ready.slice(0, 6).map((person) => (
                    <span
                      key={person.studentId}
                      title={nameOf(person)}
                      className="-mr-2 rounded-full border-2 border-white shadow-[0_4px_10px_-4px_rgba(0,0,0,0.22)]"
                    >
                      <StudentAvatar
                        student={{ id: person.studentId, firstName: person.firstName, lastName: person.lastName }}
                        size={30}
                        nameOrder={nameOrder}
                      />
                    </span>
                  ))}
                </div>
              </div>
            </div>
            <div className="flex flex-col-reverse gap-2.5 sm:flex-row">
              <Button
                type="button"
                variant="secondary"
                size="bare"
                className={cn(fascicoloButtonClass, "h-12 sm:h-11")}
                data-testid="fascicolo-todo-one-by-one"
                onClick={() => onOpenStudent(ready[0].studentId)}
              >
                {ready.length === 1 ? "Apri il fascicolo" : "Uno per uno"}
              </Button>
              <Button
                type="button"
                size="bare"
                className={cn(fascicoloButtonClass, "h-12 sm:h-11")}
                data-testid="fascicolo-todo-give-go"
                onClick={() => onGiveGo(ready)}
              >
                {ready.length === 1 ? "Dai il via" : "Dai il via a tutti"}
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {empty ? (
        <div data-testid="fascicolo-todo-empty" className="rounded-card bg-white p-5 shadow-[var(--shadow-v2-card)] sm:p-[22px]">
          <div className="flex items-center gap-4 sm:gap-[22px]">
            <img src="/images/3d/cartellina.png" alt="" width={72} height={72} className="size-14 shrink-0 object-contain sm:size-[72px]" />
            <div className="min-w-0">
              <p className="text-[19px] font-semibold leading-[1.25] tracking-[-0.3px] text-[#222222] sm:text-[22px] sm:tracking-[-0.4px]">
                Oggi è tutto a posto
              </p>
              <p className="mt-0.5 text-[14px] font-medium leading-[1.4] text-[#6a6a6a] sm:mt-[3px] sm:text-[14.5px]">
                Quando un allievo carica un documento o una scadenza si avvicina, lo trovi qui.
              </p>
            </div>
          </div>
        </div>
      ) : null}

      <DataBody className={cn(!ready.length && !empty && "!mt-0")}>
        <DataSection title="Da guardare" n={toReview.length} testId="fascicolo-todo-review">
          <DataList>
            {toReview.map((item) => (
              <DataRow
                key={item.studentId}
                face={avatar(item)}
                title={nameOf(item)}
                sub={item.reason}
                testId={`fascicolo-todo-look-${item.studentId}`}
                onClick={() => onOpenStudent(item.studentId)}
              />
            ))}
          </DataList>
        </DataSection>
        <DataSection title="In scadenza" n={expiring.length} testId="fascicolo-todo-expiring">
          <DataList>
            {expiring.map((item) => (
              <DataRow
                key={`${item.studentId}:${item.what}`}
                face={avatar(item)}
                title={nameOf(item)}
                sub={item.what}
                value={item.when}
                strong={item.strong}
                onClick={() => onOpenStudent(item.studentId)}
              />
            ))}
          </DataList>
        </DataSection>
        {/* Aspettano il via, ma il fascicolo non è completo: qui il via non c'è.
            Dalla riga si apre il fascicolo: lì la segreteria lo completa o dà il via
            lo stesso (REG-981, decisione di Tiziano del 17/12/2026). */}
        <DataSection title="Via in sospeso" n={notReady.length} testId="fascicolo-todo-not-ready">
          <DataList>
            {notReady.map((item) => (
              <DataRow
                key={item.studentId}
                face={avatar(item)}
                title={nameOf(item)}
                sub={item.what}
                onClick={() => onOpenStudent(item.studentId)}
              />
            ))}
          </DataList>
        </DataSection>
        {/* Rimandate all'allievo: né mancanti né da confermare, si aspetta lui. */}
        <DataSection title="In attesa dell'allievo" n={sentBack.length} testId="fascicolo-todo-sent-back">
          <DataList>
            {sentBack.map((item, index) => {
              // REG-981: «Blocca app» una volta per allievo
              const block = item.canRevoke && sentBack.findIndex((other) => other.studentId === item.studentId) === index;
              return (
                <DataRow
                  key={`${item.studentId}:${item.what}`}
                  face={avatar(item)}
                  title={nameOf(item)}
                  sub={block ? `${item.what} · ${item.since}` : item.what}
                  value={block ? undefined : item.since}
                  action={
                    block ? (
                      <Button type="button" variant="secondary" size="sm" data-testid={`fascicolo-todo-block-${item.studentId}`} onClick={() => setBlocking(item)}>
                        Blocca app
                      </Button>
                    ) : undefined
                  }
                  onClick={() => onOpenStudent(item.studentId)}
                />
              );
            })}
          </DataList>
        </DataSection>
      </DataBody>

      <BlockAppDialog
        student={blocking ? { studentId: blocking.studentId, firstName: blocking.firstName || blocking.name.split(" ")[0] } : null}
        open={blocking !== null}
        onOpenChange={(open) => {
          if (!open) setBlocking(null);
        }}
        onDone={onChanged}
      />
    </motion.div>
  );
}

function TodoSkeleton() {
  return (
    <div className="max-w-[860px]" data-testid="fascicolo-todo-skeleton">
      <div className="rounded-[18px] p-5 shadow-[0_0_0_1px_rgba(0,0,0,0.06)] sm:p-[22px]">
        <div className="flex items-center gap-4 sm:gap-[22px]">
          <Skeleton className="size-14 rounded-[18px] sm:size-[72px]" />
          <div className="flex-1 space-y-2.5">
            <Skeleton className="h-5 w-52 max-w-full rounded-md" />
            <Skeleton className="h-3.5 w-72 max-w-full rounded-md" />
          </div>
        </div>
      </div>
      <DataBody>
        {[2, 3].map((n) => (
          <DataSection key={n} head={<SkText w={112} line={24} h={16} />}>
            <SkList n={n} />
          </DataSection>
        ))}
      </DataBody>
    </div>
  );
}
