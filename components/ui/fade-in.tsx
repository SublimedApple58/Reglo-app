"use client";

import { motion } from "motion/react";
import { useArrivedUnderVeil } from "@/components/Layout/space-transition";

/**
 * FadeIn — apparizione morbida del contenuto reale al posto dello skeleton
 * (fade + leggera risalita). Montarlo quando i dati sono pronti:
 *
 *   {loading ? <Skeleton ... /> : <FadeIn>{contenuto}</FadeIn>}
 */
export function FadeIn({
  children,
  className,
  delay = 0,
}: {
  children: React.ReactNode;
  className?: string;
  delay?: number;
}) {
  // Montato sotto il velo di ritorno da Reglo Aula: già visibile, niente comparsa.
  const settled = useArrivedUnderVeil();
  return (
    <motion.div
      initial={settled ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: [0.25, 0.1, 0.25, 1], delay }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
