"use client";

import type { ReactNode } from "react";
import { AppFrame } from "@/components/AppFrame";

/**
 * app-navigation / decisão 1: o grupo de rotas `(app)` compartilha uma única moldura (`AppFrame`).
 * As URLs continuam as mesmas: o grupo não entra na URL.
 */
export default function AppLayout({ children }: Readonly<{ children: ReactNode }>) {
  return <AppFrame>{children}</AppFrame>;
}
