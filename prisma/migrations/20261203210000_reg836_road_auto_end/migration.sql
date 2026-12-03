-- REG-836: Road si chiude da sola a fine prevista + 15 min.
-- Solo colonne nuove: "autoEndAt" = scadenza spostata da «Continua 15 min»,
-- "autoClosed" = sessione chiusa da sola alla scadenza.
ALTER TABLE "RoadSession" ADD COLUMN "autoEndAt" TIMESTAMP(6);
ALTER TABLE "RoadSession" ADD COLUMN "autoClosed" BOOLEAN NOT NULL DEFAULT false;
