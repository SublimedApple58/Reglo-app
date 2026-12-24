"use client";

import { motion } from "motion/react";

/**
 * FadeIn — apparizione morbida del contenuto reale al posto dello skeleton
 * (SOLO opacità, 240 ms: niente spostamenti, come `Reveal`). Montarlo quando i dati sono pronti:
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
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.24, ease: [0.25, 0.1, 0.25, 1], delay }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
