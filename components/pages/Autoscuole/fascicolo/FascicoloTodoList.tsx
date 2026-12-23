"use client";

/* eslint-disable @next/next/no-img-element */

import * as React from "react";
import { motion } from "motion/react";

import { StudentAvatar } from "@/components/pages/Autoscuole/student-detail-ui";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { FascicoloTodo, TodoPerson } from "@/lib/autoscuole/fascicolo/todo";
import { formatStudentName, type StudentNameOrder } from "@/lib/autoscuole/student-name-order";
import { cn } from "@/lib/utils";

import { BlockAppDialog } from "./BlockAppDialog";
import {
  FascicoloRowItem,
  FascicoloSection,
  FascicoloSections,
  fascicoloButtonClass,
  fascicoloRowButtonClass,
} from "./fascicolo-ui";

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
    <StudentAvatar student={{ id: person.studentId, firstName: person.firstName, lastName: person.lastName }} size={40} nameOrder={nameOrder} />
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

      <FascicoloSections className={cn(ready.length > 0 && "mt-2.5 sm:mt-3.5")}>
        {toReview.length > 0 ? (
          <FascicoloSection title="Da guardare" aside={toReview.length} testId="fascicolo-todo-review">
            {toReview.map((item) => (
              <React.Fragment key={item.studentId}>
                {/* Da desktop il bottone «Guarda», a 390 px tutta la riga con la freccia. */}
                <div className="hidden sm:block">
                  <FascicoloRowItem
                    leading={avatar(item)}
                    label={nameOf(item)}
                    description={item.reason}
                    right={
                      <Button
                        type="button"
                        variant="secondary"
                        size="bare"
                        className={fascicoloRowButtonClass}
                        data-testid={`fascicolo-todo-look-${item.studentId}`}
                        onClick={() => onOpenStudent(item.studentId)}
                      >
                        Guarda
                      </Button>
                    }
                  />
                </div>
                <div className="sm:hidden">
                  <FascicoloRowItem
                    leading={avatar(item)}
                    label={nameOf(item)}
                    description={item.reason}
                    onClick={() => onOpenStudent(item.studentId)}
                  />
                </div>
              </React.Fragment>
            ))}
          </FascicoloSection>
        ) : null}

        {expiring.length > 0 ? (
          <FascicoloSection title="In scadenza" aside={expiring.length} testId="fascicolo-todo-expiring">
            {expiring.map((item) => (
              <FascicoloRowItem
                key={`${item.studentId}:${item.what}`}
                leading={avatar(item)}
                label={nameOf(item)}
                description={item.what}
                value={item.when}
                strong={item.strong}
              />
            ))}
          </FascicoloSection>
        ) : null}

        {/* Aspettano il via, ma il fascicolo non è completo: qui il via non c'è.
            Dalla riga si apre il fascicolo: lì la segreteria lo completa o dà il via
            lo stesso (REG-981, decisione di Tiziano del 17/12/2026). */}
        {notReady.length > 0 ? (
          <FascicoloSection title="Via in sospeso" aside={notReady.length} testId="fascicolo-todo-not-ready">
            {notReady.map((item) => (
              <FascicoloRowItem
                key={item.studentId}
                leading={avatar(item)}
                label={nameOf(item)}
                description={item.what}
                onClick={() => onOpenStudent(item.studentId)}
              />
            ))}
          </FascicoloSection>
        ) : null}

        {/* Rimandate all'allievo: né mancanti né da confermare, si aspetta lui. */}
        {sentBack.length > 0 ? (
          <FascicoloSection title="In attesa dell'allievo" aside={sentBack.length} testId="fascicolo-todo-sent-back">
            {sentBack.map((item, index) => {
              // REG-981: «Blocca app» da computer, una volta per allievo; a 390 px
              // la riga apre il fascicolo, dove c'è lo stesso bottone.
              const block = item.canRevoke && sentBack.findIndex((other) => other.studentId === item.studentId) === index;
              const row = (withBlock: boolean) => (
                <FascicoloRowItem
                  leading={avatar(item)}
                  label={nameOf(item)}
                  description={item.what}
                  value={item.since}
                  sentBack
                  right={
                    withBlock ? (
                      <Button
                        type="button"
                        variant="secondary"
                        size="bare"
                        className={fascicoloRowButtonClass}
                        data-testid={`fascicolo-todo-block-${item.studentId}`}
                        onClick={() => setBlocking(item)}
                      >
                        Blocca app
                      </Button>
                    ) : undefined
                  }
                  onClick={withBlock ? undefined : () => onOpenStudent(item.studentId)}
                />
              );
              return block ? (
                <React.Fragment key={`${item.studentId}:${item.what}`}>
                  <div className="hidden sm:block">{row(true)}</div>
                  <div className="sm:hidden">{row(false)}</div>
                </React.Fragment>
              ) : (
                <React.Fragment key={`${item.studentId}:${item.what}`}>{row(false)}</React.Fragment>
              );
            })}
          </FascicoloSection>
        ) : null}
      </FascicoloSections>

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
      {[2, 3].map((rows, section) => (
        <div key={section} className={cn("pb-1.5 pt-[22px]", section > 0 ? "border-t-8 border-[#f7f7f7]" : "mt-3.5")}>
          <Skeleton className="h-[18px] w-28 rounded-md" />
          <div className="mt-1.5 divide-y divide-[#efefef]">
            {Array.from({ length: rows }).map((_, index) => (
              <div key={index} className="flex min-h-[60px] items-center gap-3.5 py-3">
                <Skeleton className="size-10 rounded-full" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-3.5 w-36 max-w-[50%] rounded-md" />
                  <Skeleton className="h-3 w-52 max-w-[70%] rounded-md" />
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
