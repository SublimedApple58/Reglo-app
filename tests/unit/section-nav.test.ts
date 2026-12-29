import { sectionKind } from "@/lib/ui/section-nav";

/** Quali schermate tengono la testata e quali mostrano solo «Fatto». */
describe("sectionKind", () => {
  const base = "/it/user/autoscuole";
  it.each([
    [base, ""],
    [base, "?tab=agenda"],
    [base, "?tab=students&student=1"],
    [base, "?tab=scuole"],
    [`${base}/road`, ""],
    [`${base}/road/percorsi/1`, ""],
    [`${base}/voice`, ""],
    [`${base}/scuole/1`, ""],
  ])("%s%s è principale", (path, search) => expect(sectionKind(path, search)).toBe("main"));
  it.each([
    [base, "?tab=settings"],
    [base, "?tab=settings&pane=salaQuiz"],
    [base, "?tab=payments"],
    [`${base}/utenti`, "?role=OWNER"],
    [`${base}/ore-guida`, ""],
    [`${base}/assistenza`, ""],
  ])("%s%s è secondaria", (path, search) => expect(sectionKind(path, search)).toBe("secondary"));
});
