"use client";

import Link from "next/link";
import type { RoundCta, RoundStepView } from "@/lib/roundStep";
import { Icon } from "@/components/icons/Icon";
import { focusRing } from "@/components/admin/ui";
import { Button, buttonClass } from "@/components/ui";

/** Ação secundária destacada: borda e texto dourados, sem competir com o primário preenchido. */
const highlightedSecondary = `press inline-flex min-h-touch w-full items-center justify-center gap-2 whitespace-nowrap rounded-full border border-action bg-selected px-4 py-2 text-button text-fg-brand shadow-glow-active transition-colors duration-instant ease-standard hover:border-fg-brand hover:bg-raised ${focusRing}`;

/**
 * Stepper da rodada semanal: 4 etapas com a atual em dourado e o primário da etapa.
 * Em telas da própria etapa, `hideCtaOn` evita um CTA que leva para a página atual.
 * `onTransition` (opcional) executa a transição no lugar; sem ele, o CTA leva para a tela que tem a ação.
 */
export function RoundStepper({
  state,
  onTransition,
  busy,
  hideCtaOn,
  compact,
}: {
  state: RoundStepView;
  onTransition?: (to: string) => void;
  busy?: boolean;
  hideCtaOn?: string;
  compact?: boolean;
}) {
  const cta = state.cta;
  const secondary = state.secondaryCta;
  const hiddenOnCurrent = (action: RoundCta) =>
    Boolean(hideCtaOn && action.href === hideCtaOn && (action.kind === "link" || action.navigate));
  const showCta = Boolean(cta && !hiddenOnCurrent(cta));
  const showSecondary = Boolean(secondary && !hiddenOnCurrent(secondary));

  return (
    <nav aria-label="Etapas da rodada semanal" className="flex flex-col gap-4">
      <ol className="grid grid-cols-4 items-start gap-2 text-center">
        {state.steps.map((s) => {
          const current = s.status === "current";
          const done = s.status === "done";
          return (
            <li key={s.step} aria-current={current ? "step" : undefined} className="relative flex min-w-0 flex-col items-center gap-1.5">
              {/* Trilho até a etapa anterior: dourado no que já passou. */}
              {s.step > 1 ? (
                <span aria-hidden="true" className={`absolute right-1/2 top-[17px] mr-6 h-0.5 w-[calc(100%-2.5rem)] rounded-full ${done || current ? "bg-action" : "bg-line-subtle"}`} />
              ) : null}
              <span
                className={`flex h-9 w-9 items-center justify-center rounded-full border-2 text-label ${
                  done
                    ? "border-action bg-action text-fg-on-brand"
                    : current
                      ? "border-action bg-selected text-fg-brand"
                      : "border-line-subtle bg-subtle text-fg-muted"
                }`}
              >
                {done ? <Icon name="check" className="h-4 w-4" /> : s.step}
              </span>
              <span className={`w-full text-overline uppercase ${current ? "text-fg-brand" : "text-fg-muted"}`}>
                {s.short}
                <span className="sr-only">{done ? " (concluída)" : current ? " (etapa atual)" : " (a seguir)"}</span>
              </span>
            </li>
          );
        })}
      </ol>
      {!compact || state.blocker || showCta ? (
        <div className="flex flex-col gap-3 border-t border-line-subtle pt-4">
          <div>
            <p className="text-body-strong text-fg">{state.headline}</p>
            {state.blocker ? (
              <p className="mt-1 flex items-start gap-1 text-body text-warning">
                <Icon name="warning" className="mt-0.5" />
                {state.blocker}
              </p>
            ) : null}
          </div>
          {showCta || showSecondary ? (
            <div className={showSecondary ? "grid grid-cols-2 gap-2 [&>*]:min-w-0" : undefined}>
              {showCta && cta ? (
                cta.kind === "transition" && onTransition && !cta.navigate ? (
                  <Button fullWidth disabled={busy} onClick={() => onTransition(cta.to)} trailingIcon="arrow_forward">
                    {cta.label}
                  </Button>
                ) : (
                  <Link href={cta.href} className={buttonClass("primary", true)}>
                    {cta.label}
                    <Icon name="arrow_forward" />
                  </Link>
                )
              ) : null}
              {showSecondary && secondary ? (
                <Link href={secondary.href} className={highlightedSecondary}>
                  {secondary.label}
                </Link>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </nav>
  );
}
