-- REG-882: ultima lettura dal Portale (uffici, avvisi, cosa richiede il PIN). Solo additiva.
ALTER TABLE "PortaleCredential" ADD COLUMN "snapshot" JSONB;
ALTER TABLE "PortaleCredential" ADD COLUMN "snapshotAt" TIMESTAMP(3);
