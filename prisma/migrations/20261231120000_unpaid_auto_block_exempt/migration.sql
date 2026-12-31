-- Allievo esente dal blocco automatico per pagamenti (Robatto, 31/12/2026). Additiva.
ALTER TABLE "CompanyMember" ADD COLUMN "unpaidAutoBlockExempt" BOOLEAN NOT NULL DEFAULT false;
