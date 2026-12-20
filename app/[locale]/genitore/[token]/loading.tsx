/** REG-861 — skeleton della pagina del genitore mentre il server legge il link. */
export default function Loading() {
  const sk = "rounded-[6px] bg-[#F1F1F1] animate-pulse";
  return (
    <main className="flex min-h-svh flex-col bg-white">
      <div className="mx-auto w-full max-w-[480px]">
        <div className="flex h-16 items-center gap-[10px] px-5">
          <span className={`${sk} size-[34px] rounded-[10px]`} />
          <span className={`${sk} h-4 w-40`} />
        </div>
        <div className="px-5 pt-[26px]">
          <span className={`${sk} block h-[30px] w-44`} />
          <span className={`${sk} mt-3 block h-4 w-full`} />
          <span className={`${sk} mt-2 block h-4 w-3/4`} />
          <span className={`${sk} mt-[26px] block h-[188px] w-full rounded-[var(--radius)]`} />
        </div>
      </div>
    </main>
  );
}
