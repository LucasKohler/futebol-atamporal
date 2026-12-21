"use client";

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type Ref,
} from "react";
import { focusRing } from "@/components/admin/ui";
import { Icon, type IconName } from "@/components/icons/Icon";
import { Sheet } from "@/components/Sheet";
import { normalizeSearch } from "@/lib/adminFilters";
import { Button } from "./Button";
import { TeamDot } from "./TeamDot";

export type CustomSelectGroup = {
  name: string;
  color?: string | null;
};

export type CustomSelectOption = {
  id: string;
  label: string;
  description?: string;
  /** Quando definido (mesmo null), mostra avatar com foto ou iniciais. */
  photoUrl?: string | null;
  teamColor?: string | null;
  teamName?: string | null;
  group?: CustomSelectGroup | null;
  /** Ícone opcional à direita do nome (ex.: luva do goleiro). */
  icon?: IconName;
  disabled?: boolean;
};

type BaseProps = {
  options: CustomSelectOption[];
  label?: string;
  /** Título da folha; padrão: label. */
  title?: string;
  subtitle?: string;
  placeholder?: string;
  /** Opção extra para limpar a escolha. */
  emptyLabel?: string;
  emptyOptionsLabel?: string;
  noResultsLabel?: string;
  searchable?: boolean;
  searchPlaceholder?: string;
  disabled?: boolean;
  id?: string;
  ariaLabel?: string;
  triggerClassName?: string;
  className?: string;
  /** Ref externo do gatilho (combobox), ex.: devolver foco depois de validação nativa. */
  triggerRef?: Ref<HTMLDivElement>;
  /** Quando verdadeiro, marca o gatilho com aria-invalid. */
  ariaInvalid?: boolean;
};

export type CustomSelectProps =
  | (BaseProps & { mode: "single"; value: string; onChange: (value: string) => void })
  | (BaseProps & { mode: "multi"; value: string[]; onChange: (value: string[]) => void; maxSelections?: number });

const CLEAR_KEY = "__clear__";

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = parts[0][0] ?? "";
  const last = parts.length > 1 ? parts[parts.length - 1][0] ?? "" : "";
  return `${first}${last}`.toUpperCase().slice(0, 2);
}

function Avatar({ name, photoUrl, small = false }: { name: string; photoUrl?: string | null; small?: boolean }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const size = small ? "h-7 w-7 text-label" : "h-9 w-9 text-body-strong";
  if (photoUrl && failedUrl !== photoUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- avatar do jogador pode vir de URL externa/relativa
      <img
        src={photoUrl}
        alt=""
        data-player-avatar
        className={[size, "shrink-0 rounded-full object-cover"].join(" ")}
        onError={() => setFailedUrl(photoUrl)}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      data-player-avatar
      className={[size, "inline-flex shrink-0 items-center justify-center rounded-full bg-raised font-semibold uppercase text-fg-secondary"].join(" ")}
    >
      {initialsOf(name)}
    </span>
  );
}

/** Bolinha da cor do time + rótulo só para leitor de tela (nunca "(Verde)" visível). */
function OptionTeam({ option, size = 10 }: { option: CustomSelectOption; size?: number }) {
  if (!option.teamColor && !option.teamName) return null;
  return (
    <TeamDot
      team={{ color: option.teamColor ?? null, name: option.teamName ?? "" }}
      size={size}
      showLabel={false}
      className="shrink-0"
    />
  );
}

type Section = { key: string; group: CustomSelectGroup | null; options: CustomSelectOption[] };

/**
 * Seletor customizado em folha inferior (sobre `Sheet`): escolha única ou múltipla, com busca e
 * agrupamento opcionais. No multi com `maxSelections`, a edição fica em rascunho até "Confirmar (n)";
 * fechar sem confirmar descarta. Teclado: setas/Home/End, Enter/Espaço e Esc (devolve foco ao gatilho).
 */
export function CustomSelect(props: CustomSelectProps) {
  const {
    options,
    label,
    title,
    subtitle,
    placeholder = "Selecione",
    emptyLabel,
    emptyOptionsLabel = "Nenhuma opção disponível.",
    noResultsLabel = "Nenhum resultado encontrado",
    searchable = false,
    searchPlaceholder = "Buscar",
    disabled = false,
    id,
    ariaLabel,
    triggerClassName,
    className,
    triggerRef: externalTriggerRef,
    ariaInvalid = false,
  } = props;

  const generatedId = useId();
  const triggerId = id ?? generatedId;
  const labelId = `${triggerId}-label`;
  const listboxId = `${triggerId}-listbox`;
  const triggerRef = useRef<HTMLDivElement>(null);
  const setTriggerRef = useCallback(
    (node: HTMLDivElement | null) => {
      triggerRef.current = node;
      if (typeof externalTriggerRef === "function") externalTriggerRef(node);
      else if (externalTriggerRef) externalTriggerRef.current = node;
    },
    [externalTriggerRef],
  );
  const listRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState<string[]>(props.mode === "multi" ? props.value : []);

  const maxSelections = props.mode === "multi" ? props.maxSelections : undefined;
  const draftIds = new Set(options.map((option) => option.id));
  const validDraft = props.mode === "multi" ? draft.filter((id) => draftIds.has(id)) : [];

  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);

  const selectedSingle = props.mode === "single" ? options.find((option) => option.id === props.value) ?? null : null;
  const selectedMulti =
    props.mode === "multi"
      ? props.value
          .map((value) => options.find((option) => option.id === value))
          .filter((option): option is CustomSelectOption => Boolean(option))
      : [];
  const isFilled = props.mode === "single" ? Boolean(selectedSingle) : selectedMulti.length > 0;

  const close = (returnFocus = true) => {
    setOpen(false);
    setQuery("");
    if (returnFocus) triggerRef.current?.focus();
  };

  const openSheet = () => {
    if (disabled) return;
    if (props.mode === "multi") setDraft(props.value);
    setQuery("");
    setOpen(true);
  };

  const choose = (optionId: string) => {
    if (disabled) return;
    if (optionId === CLEAR_KEY) {
      if (props.mode === "single") {
        props.onChange("");
        close(true);
      } else {
        setDraft([]);
      }
      return;
    }
    const option = options.find((item) => item.id === optionId);
    if (!option || option.disabled) return;
    if (props.mode === "single") {
      props.onChange(option.id);
      close(true);
      return;
    }
    setDraft((previous) => {
      const valid = previous.filter((value) => draftIds.has(value));
      if (valid.includes(option.id)) return valid.filter((value) => value !== option.id);
      if (maxSelections !== undefined && valid.length >= maxSelections) return valid;
      return [...valid, option.id];
    });
  };

  const removeChip = (optionId: string) => {
    if (disabled || props.mode !== "multi") return;
    props.onChange(props.value.filter((value) => value !== optionId));
  };

  const confirmMulti = () => {
    if (props.mode !== "multi") return;
    props.onChange(validDraft);
    close(true);
  };

  const normalizedQuery = normalizeSearch(query);
  const filteredOptions = useMemo(() => {
    if (!normalizedQuery) return options;
    return options.filter((option) => {
      const haystack = normalizeSearch(
        [option.label, option.description ?? "", option.teamName ?? "", option.group?.name ?? ""].join(" "),
      );
      return haystack.includes(normalizedQuery);
    });
  }, [options, normalizedQuery]);

  const sections = useMemo(() => {
    const grouped = new Map<string, Section>();
    for (const option of filteredOptions) {
      const group = option.group ?? null;
      const groupKey = group ? `group:${group.name}:${group.color ?? ""}` : "none";
      let section = grouped.get(groupKey);
      if (!section) {
        section = { key: groupKey, group, options: [] };
        grouped.set(groupKey, section);
      }
      section.options.push(option);
    }
    return [...grouped.values()];
  }, [filteredOptions]);

  const showClear = Boolean(emptyLabel) && normalizedQuery.length === 0;
  const clearSelected = props.mode === "single" ? !selectedSingle : validDraft.length === 0;

  const optionClass = (selected: boolean, blocked: boolean) =>
    [
      "flex min-h-touch w-full items-center gap-2 rounded-control border px-3 py-2 text-left text-body transition-colors duration-fast ease-standard",
      selected ? "border-action-primary bg-selected text-fg" : "border-transparent bg-raised text-fg hover:border-line-subtle",
      blocked ? "cursor-not-allowed opacity-50" : "",
      focusRing,
    ]
      .filter(Boolean)
      .join(" ");

  const renderOption = (option: CustomSelectOption) => {
    const selected = props.mode === "single" ? props.value === option.id : validDraft.includes(option.id);
    const atLimit = props.mode === "multi" && maxSelections !== undefined && validDraft.length >= maxSelections;
    const blocked = Boolean(option.disabled) || (!selected && atLimit);
    return (
      <div
        key={option.id}
        role="option"
        tabIndex={-1}
        aria-selected={selected}
        aria-disabled={blocked || undefined}
        data-option-id={option.id}
        onClick={() => {
          if (!blocked) choose(option.id);
        }}
        className={optionClass(selected, blocked)}
      >
        {option.photoUrl !== undefined ? <Avatar name={option.label} photoUrl={option.photoUrl} /> : null}
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="min-w-0 flex-1 break-words text-body-strong text-fg">{option.label}</span>
            <OptionTeam option={option} />
            {option.icon ? <Icon name={option.icon} size={16} className="shrink-0 text-fg-muted" /> : null}
          </span>
          {option.description ? <span className="text-caption text-fg-secondary">{option.description}</span> : null}
        </span>
        {props.mode === "multi" ? (
          <span
            aria-hidden="true"
            data-checkbox
            className={[
              "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2",
              selected ? "border-action bg-action text-fg-on-brand" : "border-line-control text-transparent",
            ].join(" ")}
          >
            {selected ? <Icon name="check" size={16} /> : null}
          </span>
        ) : selected ? (
          <Icon name="check" size={18} className="ml-auto shrink-0 text-fg-brand" />
        ) : null}
      </div>
    );
  };

  const renderClearOption = () => (
    <div
      key="__clear__"
      role="option"
      tabIndex={-1}
      aria-selected={clearSelected}
      data-clear-option
      onClick={() => choose(CLEAR_KEY)}
      className={optionClass(clearSelected, false)}
    >
      <span
        aria-hidden="true"
        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-dashed border-line-control text-fg-muted"
      >
        <Icon name="close" size={16} />
      </span>
      <span className="min-w-0 flex-1 break-words text-body-strong text-fg">{emptyLabel}</span>
      {clearSelected ? <Icon name="check" size={18} className="ml-auto shrink-0 text-fg-brand" /> : null}
    </div>
  );

  const activateOptionElement = (element: HTMLElement) => {
    if (element.hasAttribute("data-clear-option")) {
      choose(CLEAR_KEY);
      return;
    }
    const optionId = element.getAttribute("data-option-id");
    if (optionId !== null) choose(optionId);
  };

  const onListKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement | null;
    const optionEl = target?.closest<HTMLElement>('[role="option"]');
    if (event.key === "Enter" || event.key === " ") {
      if (!optionEl || !listRef.current?.contains(optionEl)) return;
      event.preventDefault();
      activateOptionElement(optionEl);
      return;
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    const list = listRef.current;
    if (!list) return;
    const items = Array.from(list.querySelectorAll<HTMLElement>('[role="option"]'));
    if (items.length === 0) return;
    event.preventDefault();
    const currentIndex = items.indexOf(document.activeElement as HTMLElement);
    let nextIndex = currentIndex;
    if (event.key === "ArrowDown") nextIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % items.length;
    else if (event.key === "ArrowUp") nextIndex = currentIndex <= 0 ? items.length - 1 : currentIndex - 1;
    else if (event.key === "Home") nextIndex = 0;
    else nextIndex = items.length - 1;
    items[nextIndex]?.focus();
  };

  const onSearchKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const items = Array.from(listRef.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? []);
    if (items.length === 0) return;
    event.preventDefault();
    (event.key === "ArrowDown" ? items[0] : items[items.length - 1])?.focus();
  };

  const onTriggerKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    if (event.key === "Enter" || event.key === " " || event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      openSheet();
    }
  };

  useEffect(() => {
    if (!open) return;
    const list = listRef.current;
    if (!list) return;
    const preferred =
      list.querySelector<HTMLElement>('[role="option"][aria-selected="true"]') ??
      list.querySelector<HTMLElement>('[role="option"]');
    if (preferred) preferred.focus();
    else searchRef.current?.focus();
  }, [open]);

  const sheetTitle = title ?? label ?? placeholder ?? "Selecionar";
  const sheetSubtitle =
    subtitle ?? (props.mode === "multi" && maxSelections !== undefined ? `Escolha até ${maxSelections}` : undefined);
  const headerExtra =
    props.mode === "multi" && maxSelections !== undefined ? (
      <span
        data-count-badge
        className="shrink-0 rounded-full border border-line-subtle bg-raised px-2 py-0.5 text-label tabular-nums text-fg-brand"
      >
        {validDraft.length}/{maxSelections}
      </span>
    ) : undefined;
  const footer =
    props.mode === "multi" ? (
      <Button variant="primary" fullWidth onClick={confirmMulti}>
        Confirmar ({validDraft.length})
      </Button>
    ) : undefined;

  const triggerClasses = [
    "flex min-h-touch w-full items-center justify-between gap-2 rounded-control border px-3 py-2 text-left text-body-lg text-fg transition-colors duration-fast ease-standard",
    open ? "border-action bg-raised ring-2 ring-focus" : "border-line-control bg-subtle hover:border-fg-secondary",
    disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer",
    focusRing,
    triggerClassName ?? "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={["flex flex-col gap-1", className ?? ""].filter(Boolean).join(" ")}>
      {label ? (
        <label
          id={labelId}
          htmlFor={triggerId}
          onClick={(event) => {
            event.preventDefault();
            if (!disabled) triggerRef.current?.focus();
          }}
          className="text-label uppercase tracking-wider text-fg-secondary"
        >
          {label}
        </label>
      ) : null}
      <div
        ref={setTriggerRef}
        id={triggerId}
        role="combobox"
        tabIndex={disabled ? -1 : 0}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-label={ariaLabel}
        aria-labelledby={!ariaLabel && label ? labelId : undefined}
        aria-disabled={disabled || undefined}
        aria-invalid={ariaInvalid ? "true" : undefined}
        data-state={isFilled ? "filled" : "empty"}
        onClick={() => {
          if (disabled) return;
          if (open) close(false);
          else openSheet();
        }}
        onKeyDown={onTriggerKeyDown}
        className={triggerClasses}
      >
        {props.mode === "single" ? (
          selectedSingle ? (
            <span className="flex min-w-0 flex-1 items-center gap-2">
              {selectedSingle.photoUrl !== undefined ? (
                <Avatar name={selectedSingle.label} photoUrl={selectedSingle.photoUrl} small />
              ) : null}
              <span className="min-w-0 flex-1 truncate text-fg">{selectedSingle.label}</span>
              <OptionTeam option={selectedSingle} />
              {selectedSingle.icon ? <Icon name={selectedSingle.icon} size={16} className="shrink-0 text-fg-muted" /> : null}
            </span>
          ) : (
            <span className="min-w-0 flex-1 truncate text-fg-placeholder">{placeholder}</span>
          )
        ) : selectedMulti.length > 0 ? (
          <span className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
            {selectedMulti.map((option) => (
              <span
                key={option.id}
                data-chip
                className="inline-flex min-h-touch max-w-full items-center gap-1 rounded-full border border-line-subtle bg-raised pl-1.5 pr-0.5 text-label text-fg"
              >
                {option.photoUrl !== undefined ? (
                  <Avatar name={option.label} photoUrl={option.photoUrl} small />
                ) : null}
                <span className="max-w-[10rem] truncate">{option.label}</span>
                <OptionTeam option={option} size={8} />
                {option.icon ? <Icon name={option.icon} size={14} className="shrink-0 text-fg-muted" /> : null}
                <button
                  type="button"
                  aria-label={`Remover ${option.label}`}
                  disabled={disabled}
                  onClick={(event) => {
                    event.stopPropagation();
                    removeChip(option.id);
                  }}
                  onKeyDown={(event) => event.stopPropagation()}
                  className={`inline-flex min-h-touch min-w-touch shrink-0 items-center justify-center rounded-full text-fg-secondary hover:text-fg disabled:cursor-not-allowed ${focusRing}`}
                >
                  <Icon name="close" size={16} />
                </button>
              </span>
            ))}
          </span>
        ) : (
          <span className="min-w-0 flex-1 truncate text-fg-placeholder">{placeholder}</span>
        )}
        <Icon
          name={open ? "expand_less" : "expand_more"}
          size={20}
          className={["shrink-0 transition-transform duration-fast", open ? "text-fg-brand" : "text-fg-muted"].join(" ")}
        />
      </div>

      <Sheet
        open={open}
        title={sheetTitle}
        subtitle={sheetSubtitle}
        headerExtra={headerExtra}
        footer={footer}
        onClose={() => close(true)}
      >
        <div className="flex flex-col gap-md">
          {searchable ? (
            <div className="flex min-h-touch items-center gap-2 rounded-control border border-line-control bg-raised px-3">
              <Icon name="search" size={20} className="shrink-0 text-fg-muted" />
              <input
                ref={searchRef}
                type="search"
                aria-label={searchPlaceholder}
                placeholder={searchPlaceholder}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={onSearchKeyDown}
                className="min-h-touch min-w-0 flex-1 bg-transparent text-body-lg text-fg placeholder:text-fg-placeholder focus:outline-none"
              />
              {query ? (
                <button
                  type="button"
                  aria-label="Limpar busca"
                  onClick={() => {
                    setQuery("");
                    searchRef.current?.focus();
                  }}
                  className={`inline-flex min-h-touch min-w-touch shrink-0 items-center justify-center rounded-full text-fg-secondary hover:text-fg ${focusRing}`}
                >
                  <Icon name="close" size={18} />
                </button>
              ) : null}
            </div>
          ) : null}

          <div
            ref={listRef}
            id={listboxId}
            role="listbox"
            aria-label={ariaLabel ?? sheetTitle}
            aria-multiselectable={props.mode === "multi"}
            onKeyDown={onListKeyDown}
            className="flex flex-col gap-1"
          >
            {showClear ? renderClearOption() : null}
            {filteredOptions.length === 0 ? (
              <div role="status" className="flex flex-col items-center justify-center gap-2 py-6 text-center">
                <span
                  aria-hidden="true"
                  className="flex h-11 w-11 items-center justify-center rounded-full border border-line-subtle bg-raised text-fg-muted"
                >
                  <Icon name={options.length === 0 ? "person_search" : "search_off"} size={22} />
                </span>
                <p className="text-body text-fg-secondary">
                  {options.length === 0 ? emptyOptionsLabel : noResultsLabel}
                </p>
              </div>
            ) : (
              sections.map((section, index) => {
                const groupId = section.group ? `${listboxId}-group-${index}` : undefined;
                return (
                  <div
                    key={section.key}
                    role={section.group ? "group" : undefined}
                    aria-labelledby={groupId}
                    className="flex flex-col gap-1"
                  >
                    {section.group ? (
                      <div className="flex items-center gap-2 px-1 py-1">
                        <TeamDot
                          team={{ color: section.group.color ?? null, name: section.group.name }}
                          size={10}
                          showLabel={false}
                          className="shrink-0"
                        />
                        <span id={groupId} className="text-label uppercase tracking-wider text-fg-secondary">
                          {section.group.name}
                        </span>
                      </div>
                    ) : null}
                    {section.options.map((option) => renderOption(option))}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </Sheet>
    </div>
  );
}
