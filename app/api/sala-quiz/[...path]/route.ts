import { NextResponse } from "next/server";
import { z, ZodError } from "zod";
import { formatError } from "@/lib/utils";
import { AppBlockedError } from "@/lib/autoscuole/fascicolo/app-block";
import { clientIp, hitRateLimit } from "@/lib/auth/rate-limit";
import {
  SalaQuizError,
  describeStudent,
  endStudentSession,
  isSalaQuizAvailable,
  loginWithQuizCode,
  pairStation,
  requireStation,
  resolveActor,
  resolveStation,
  resolveStudentSession,
} from "@/lib/sala-quiz/server";
import {
  abandonQuiz,
  answerQuiz,
  completeQuiz,
  quizChapterSchede,
  quizChapters,
  quizChaptersWithSchede,
  quizExamSchede,
  quizResult,
  quizStudentStats,
  startChapterScheda,
  startExamScheda,
  startQuiz,
} from "@/lib/autoscuole/quiz-service";
import { theoryChapter, theoryOverview, theoryTopic } from "@/lib/autoscuole/quiz-theory-service";
import { parseChapterNumber, parseTopicSlug } from "@/lib/autoscuole/quiz-theory-resolve";

/**
 * API della sala quiz (REG-975). Pubbliche (fuori dal middleware come tutte le
 * `/api`), le protegge il cookie della postazione; quelle dell'allievo anche
 * il cookie dell'allievo collegato. Servono i quiz e le lezioni di teoria
 * (REG-978): stessa logica dell'app (`lib/autoscuole/quiz-service.ts`,
 * `quiz-theory-service.ts`). Vedi docs/features/sala-quiz.md.
 */

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ path: string[] }> };

const ok = (data: unknown) =>
  NextResponse.json({ success: true, data }, { headers: { "Cache-Control": "no-store" } });

function fail(error: unknown) {
  if (error instanceof SalaQuizError || error instanceof AppBlockedError) {
    return NextResponse.json(
      { success: false, code: error.code, message: error.message },
      { status: error.status },
    );
  }
  if (error instanceof ZodError) {
    return NextResponse.json({ success: false, message: "Richiesta non valida." }, { status: 400 });
  }
  return NextResponse.json({ success: false, message: formatError(error) }, { status: 400 });
}

async function body(request: Request) {
  try {
    return await request.json();
  } catch {
    return {};
  }
}

const uuid = z.string().uuid();

// ── GET ───────────────────────────────────────────────────────────────────────

const expectLinked = (request: Request) => request.headers.get("x-sala-allievo") === "1";

export async function GET(request: Request, { params }: Ctx) {
  const { path } = await params;
  const route = path.join("/");
  try {
    // Stato della postazione: risponde anche se non è collegata (la pagina
    // decide se mostrare il codice di collegamento).
    if (route === "stato") {
      const station = await resolveStation();
      if (!station) return ok({ station: null });
      const active = isSalaQuizAvailable(station.company);
      const session = active ? await resolveStudentSession(station) : null;
      return ok({
        station: { name: station.name, companyName: station.company.name },
        active,
        student: session ? await describeStudent(station.companyId, session.studentId) : null,
      });
    }

    const { actor } = await resolveActor({ expectLinked: expectLinked(request) });
    switch (true) {
      case route === "capitoli":
        return ok(await quizChapters(actor));
      case route === "statistiche":
        return ok(await quizStudentStats(actor));
      case route === "argomenti":
        return ok(await quizChaptersWithSchede(actor));
      case route === "schede-esame":
        return ok(await quizExamSchede(actor));
      case path[0] === "argomenti" && path[2] === "schede" && path.length === 3:
        return ok(await quizChapterSchede(actor, uuid.parse(path[1])));
      case path[0] === "sessioni" && path.length === 2:
        return ok(await quizResult(actor, uuid.parse(path[1])));
      // REG-978: lezioni di teoria (leggere non richiede il profilo collegato).
      case route === "teoria":
        return ok(await theoryOverview(actor));
      case path[0] === "teoria" && path.length === 2: {
        const n = parseChapterNumber(path[1]);
        if (n !== null) return ok(await theoryChapter(actor, n));
        break;
      }
      case path[0] === "teoria" && path[2] === "temi" && path.length === 4: {
        const n = parseChapterNumber(path[1]);
        const slug = parseTopicSlug(path[3]);
        if (n !== null && slug !== null) return ok(await theoryTopic(actor, n, slug));
        break;
      }
    }
    return NextResponse.json({ success: false, message: "Non trovato." }, { status: 404 });
  } catch (error) {
    return fail(error);
  }
}

// ── POST ──────────────────────────────────────────────────────────────────────

export async function POST(request: Request, { params }: Ctx) {
  const { path } = await params;
  const route = path.join("/");
  try {
    if (route === "postazione/collega") {
      // Il codice ha 6 cifre: senza un limite per IP si indovinerebbe.
      if (!(await hitRateLimit(`sala-quiz:pair:${clientIp(request)}`, 10, 15 * 60))) {
        throw new SalaQuizError("RATE_LIMITED", "Troppi tentativi. Riprova fra qualche minuto.", 429);
      }
      const input = z
        .object({ code: z.string().max(20), name: z.string().max(60).optional() })
        .parse(await body(request));
      return ok(await pairStation(input.code, input.name ?? ""));
    }

    if (route === "accesso") {
      const station = await requireStation();
      const input = z.object({ code: z.string().max(20) }).parse(await body(request));
      return ok({ student: await loginWithQuizCode(station, input.code, clientIp(request)) });
    }

    if (route === "esci") {
      await endStudentSession();
      return ok({ ended: true });
    }

    const { actor } = await resolveActor({ expectLinked: expectLinked(request) });
    switch (true) {
      case route === "sessioni":
        return ok(await startQuiz(actor, await body(request)));
      case path[0] === "schede" && path[2] === "avvia" && path.length === 3:
        return ok(await startChapterScheda(actor, { schedaId: path[1] }));
      case path[0] === "schede-esame" && path[2] === "avvia" && path.length === 3:
        return ok(await startExamScheda(actor, { schedaId: path[1] }));
      case path[0] === "sessioni" && path[2] === "risposta" && path.length === 3:
        return ok(
          await answerQuiz(
            actor,
            { ...(await body(request)), sessionId: path[1] },
            { allowChange: true },
          ),
        );
      case path[0] === "sessioni" && path[2] === "chiudi" && path.length === 3:
        return ok(await completeQuiz(actor, { sessionId: path[1] }));
      case path[0] === "sessioni" && path[2] === "abbandona" && path.length === 3:
        return ok(await abandonQuiz(actor, { sessionId: path[1] }));
    }
    return NextResponse.json({ success: false, message: "Non trovato." }, { status: 404 });
  } catch (error) {
    return fail(error);
  }
}
