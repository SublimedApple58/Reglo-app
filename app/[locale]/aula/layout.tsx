import type { ReactNode } from "react";
import { AulaBase } from "@/components/aula-v2/base";

// REG-978 piano 006: i componenti di Aula v2 costruiscono i collegamenti da qui.
export default async function AulaLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  return <AulaBase base={`/${locale}/aula`}>{children}</AulaBase>;
}
