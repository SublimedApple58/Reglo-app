-- «Da fare» nella campanella (piano ui/009): una notifica aperta per ogni cosa da fare. Solo additiva.
ALTER TABLE "AutoscuolaNotification" ADD COLUMN "dedupeKey" TEXT;
ALTER TABLE "AutoscuolaNotification" ADD COLUMN "resolvedAt" TIMESTAMP(6);
ALTER TABLE "AutoscuolaNotification" ADD COLUMN "hiddenAt" TIMESTAMP(6);

-- Le righe senza chiave (tutte le altre notifiche e quelle risolte) non si toccano: i NULL non si escludono fra loro.
CREATE UNIQUE INDEX "AutoscuolaNotification_companyId_dedupeKey_key" ON "AutoscuolaNotification"("companyId", "dedupeKey");
