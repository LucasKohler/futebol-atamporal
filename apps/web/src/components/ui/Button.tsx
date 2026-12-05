import type { ButtonHTMLAttributes, ReactNode, Ref } from "react";
import { dangerButton, gameButton, primaryButton, secondaryButton, textButton } from "@/components/admin/ui";
import { Icon, type IconName } from "@/components/icons/Icon";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "game";

const VARIANT: Record<ButtonVariant, string> = {
  primary: primaryButton,
  secondary: secondaryButton,
  ghost: textButton,
  danger: dangerButton,
  game: gameButton,
};

/** Classes do botão para usar em `<Link>` (mesmo visual). */
export function buttonClass(variant: ButtonVariant = "primary", fullWidth = false, extra?: string) {
  return [VARIANT[variant], fullWidth ? "w-full" : "", extra ?? ""].filter(Boolean).join(" ");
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
      {icon ? <Icon name={icon} /> : null}
      <span className={loading ? "opacity-70" : undefined}>{children}</span>
      {trailingIcon ? <Icon name={trailingIcon} /> : null}
    </button>
  );
}
