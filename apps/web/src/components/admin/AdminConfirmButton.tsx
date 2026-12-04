"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/Dialog";

/**
 * Ação do admin que pede confirmação antes (remover, devolver, concluir…). Usa o ConfirmDialog do design system:
 * o botão destrutivo só aparece dentro da confirmação, e o foco inicial fica na ação segura.
 */
export function AdminConfirmButton({
  label,
  confirmLabel,
  question,
  onConfirm,
  disabled,
  tone = "danger",
  className,
}: {
  label: string;
  confirmLabel: string;
  question: string;
  onConfirm: () => void;
  disabled?: boolean;
  tone?: "danger" | "neutral";
  className?: string;
}) {
  const [asking, setAsking] = useState(false);
  return (
    <>
      <Button variant="secondary" disabled={disabled} onClick={() => setAsking(true)} className={className}>
        {label}
      </Button>
      <ConfirmDialog
        open={asking}
        title={question}
        confirmLabel={confirmLabel}
        tone={tone === "danger" ? "danger" : "primary"}
        onConfirm={() => {
          setAsking(false);
          onConfirm();
        }}
        onCancel={() => setAsking(false)}
      />
    </>
  );
}
