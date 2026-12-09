-- REG-861: firma del genitore dal link personale (senza codice SMS), additiva.
ALTER TABLE "AutoscuolaSignature" ALTER COLUMN "phone" DROP NOT NULL;
ALTER TABLE "AutoscuolaSignature" ADD COLUMN "method" TEXT NOT NULL DEFAULT 'sms_code';
ALTER TABLE "AutoscuolaSignature" ADD COLUMN "textSha256" TEXT;
ALTER TABLE "AutoscuolaSignature" ADD COLUMN "reviewedAt" TIMESTAMP(6);
ALTER TABLE "AutoscuolaSignature" ADD COLUMN "reviewedById" UUID;
