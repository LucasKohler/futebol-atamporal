"use client";

import { CustomSelect, type CustomSelectOption } from "./CustomSelect";
import type { IconName } from "@/components/icons/Icon";

export type PlayerOption = {
  id: string;
  name: string;
  photoUrl?: string | null;
  teamColor?: string | null;
  teamName?: string | null;
  subtitle?: string;
  /** Mostra o ícone de goleiro (luva) no item e no gatilho. */
  isGoalkeeper?: boolean;
  icon?: IconName;
};

type BaseProps = {
  options: PlayerOption[];
  label?: string;
  title?: string;
  subtitle?: string;
  placeholder?: string;
  emptyLabel?: string;
  searchable?: boolean;
  searchPlaceholder?: string;
  noResultsLabel?: string;
  emptyOptionsLabel?: string;
  /** Agrupa por time (TeamDot + nome em uppercase) quando o jogador tem time. */
  groupByTeam?: boolean;
  disabled?: boolean;
  id?: string;
  ariaLabel?: string;
  className?: string;
};

export type PlayerSelectProps =
  | (BaseProps & { mode: "single"; value: string; onChange: (value: string) => void })
  | (BaseProps & { mode: "multi"; value: string[]; onChange: (value: string[]) => void; maxSelections?: number });

const GOALKEEPER_ICON: IconName = "sports_handball";

function toCustomOptions(options: PlayerOption[], groupByTeam: boolean): CustomSelectOption[] {
  return options.map((option) => {
    const hasTeam = Boolean(option.teamName || option.teamColor);
    return {
      id: option.id,
      label: option.name,
      description: option.subtitle,
      photoUrl: option.photoUrl ?? null,
      teamColor: option.teamColor,
      teamName: option.teamName,
      group: groupByTeam && hasTeam ? { name: option.teamName ?? option.teamColor ?? "", color: option.teamColor ?? null } : null,
      icon: option.icon ?? (option.isGoalkeeper ? GOALKEEPER_ICON : undefined),
    };
  });
}

/**
 * Seletor de jogadores do Design System (single/multi) sobre o `CustomSelect` em folha inferior:
 * busca, agrupamento por time, chips no multi e `maxSelections` com confirmação no rodapé.
 */
export function PlayerSelect(props: PlayerSelectProps) {
  const {
    options,
    label,
    title,
    subtitle,
    placeholder,
    emptyLabel,
    searchable = true,
    searchPlaceholder = "Buscar jogador",
    noResultsLabel = "Nenhum jogador encontrado",
    emptyOptionsLabel = "Nenhum jogador disponível.",
    groupByTeam = true,
    disabled = false,
    id,
    ariaLabel,
    className,
  } = props;

  const customOptions = toCustomOptions(options, groupByTeam);
  const common = {
    options: customOptions,
    label,
    title,
    subtitle,
    placeholder,
    emptyLabel,
    searchable,
    searchPlaceholder,
    noResultsLabel,
    emptyOptionsLabel,
    disabled,
    id,
    ariaLabel,
    className,
  };

  if (props.mode === "single") {
    return <CustomSelect {...common} mode="single" value={props.value} onChange={props.onChange} />;
  }

  return (
    <CustomSelect
      {...common}
      mode="multi"
      value={props.value}
      maxSelections={props.maxSelections}
      onChange={props.onChange}
    />
  );
}
