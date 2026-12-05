import { ICON_PATHS, type FilledIconName, type IconName } from "./iconPaths";

export type { IconName, FilledIconName };

type Props = {
  name: IconName;
  /** Usa a versão preenchida quando existir (ex.: item ativo da barra inferior). */
  filled?: boolean;
  /** Tamanho em px; padrão 20 (= --icon-md). */
  size?: number;
  className?: string;
  /** Rótulo acessível. Sem ele o ícone é decorativo (o texto ao lado nomeia a ação). */
  label?: string;
};

/**
 * Material Symbols Outlined como SVG inline (ui-design-system). Sem fonte externa: não há texto de ligadura
 * aparecendo antes da fonte carregar e o tamanho é reservado desde o primeiro frame.
 */
export function Icon({ name, filled = false, size = 20, className, label }: Props) {
  const filledKey = `${name}-fill` as keyof typeof ICON_PATHS;
  const d = filled && filledKey in ICON_PATHS ? ICON_PATHS[filledKey] : ICON_PATHS[name];
  const a11y = label ? { role: "img", "aria-label": label } : { "aria-hidden": true as const, focusable: "false" as const };
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 -960 960 960"
      width={size}
      height={size}
      fill="currentColor"
      className={["shrink-0", className].filter(Boolean).join(" ")}
      data-icon={name}
      {...a11y}
    >
      <path d={d} />
    </svg>
  );
}
