-- Piano gestionale/012: «Attiva il fascicolo» per un singolo allievo già iscritto. Solo additiva.
ALTER TABLE "CompanyMember" ADD COLUMN "dossierActivatedAt" TIMESTAMP(6);
ALTER TABLE "CompanyMember" ADD COLUMN "dossierActivatedById" UUID;
