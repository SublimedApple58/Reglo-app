import { Metadata } from "next";
import { AulaLiveCode } from "@/components/aula-v2/LiveCode";

export const metadata: Metadata = {
  title: "Reglo — Quiz in classe",
};

// REG-978: per chi non inquadra il QR, «andate su …/aula-live e scrivete il codice».
export default function AulaLiveCodePage() {
  return <AulaLiveCode />;
}
