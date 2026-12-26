import type { ButtonHTMLAttributes, ReactNode, Ref } from "react";
import { dangerButton, focusRing, gameButton, primaryButton, secondaryButton, textButton } from "@/components/admin/ui";
import { Icon, type IconName } from "@/components/icons/Icon";

export type ButtonVariant = "primary" | "secondary" | "secondary-compact" | "ghost" | "danger" | "game";

/** Secundário compacto (par de ações em uma linha): pílula contornada, rótulo `label` e sem quebra de texto. */
const secondaryCompactButton = `press inline-flex min-h-touch items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-line-control bg-subtle px-3 py-2 text-label text-fg transition-colors duration-instant ease-standard hover:border-fg-secondary hover:bg-raised disabled:cursor-not-allowed disabled:opacity-50 ${focusRing}`;

const VARIANT: Record<ButtonVariant, string> = {
  primary: primaryButton,
  secondary: secondaryButton,
  "secondary-compact": secondaryCompactButton,
  ghost: textButton,
  danger: dangerButton,
  game: gameButton,
};

/** Classes do botão para usar em `<Link>` (mesmo visual). */
export function buttonClass(variant: ButtonVariant = "primary", fullWidth = false, extra?: string) {
  return [VARIANT[variant], fullWidth ? "w-full" : "", extra ?? ""].filter(Boolean).join(" ");
}

/** Par de botões secundários em uma linha (375 px), com colunas iguais e sem estouro de largura. */
export function ButtonPair({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={["grid grid-cols-2 gap-2 [&>*]:min-w-0 max-[359px]:[&_svg]:hidden", className ?? ""].join(" ")}>{children}</div>;
}

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> & {
  variant?: ButtonVariant;
  fullWidth?: boolean;
  /** Ícone à esquerda (decorativo). */
  icon?: IconName;
  /** Ícone à direita (ex.: arrow_forward em CTA). */
  trailingIcon?: IconName;
  /** Mostra "carregando" sem mudar a largura; o botão fica desabilitado e com aria-busy. */
  loading?: boolean;
  ref?: Ref<HTMLButtonElement>;
  children: ReactNode;
};

/**
 * Botão do design system: pílula, ≥ 44 px (56 px no modo jogo), foco com anel dourado.
 * Regra: no máximo um `primary` visível por tela; `danger` só dentro de confirmação.
 */
export function Button({ variant = "primary", fullWidth, icon, trailingIcon, loading, disabled, className, children, type, ref, ...rest }: Props) {
  return (
    <button
      ref={ref}
      type={type ?? "button"}
      data-variant={variant}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClass(variant, fullWidth, className)}
      {...rest}
    >
      {icon ? <Icon name={icon} size={variant === "secondary-compact" ? 18 : undefined} /> : null}
      <span className={loading ? "opacity-70" : undefined}>{children}</span>
      {trailingIcon ? <Icon name={trailingIcon} /> : null}
    </button>
  );
}
