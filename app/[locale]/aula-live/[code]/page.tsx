import { Metadata } from "next";
import { AulaLivePhone } from "@/components/aula-v2/LivePhone";

export const metadata: Metadata = {
  title: "Reglo — Quiz in classe",
};

// Pagina pubblica (senza account): l'allievo ci arriva dal QR, che non porta la
// lingua (/aula-live/<CODICE>). REG-978: telefono di Aula v2.
export default async function AulaStudentPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <AulaLivePhone code={code.toUpperCase()} />;
}
