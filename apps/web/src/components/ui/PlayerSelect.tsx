"use client";

import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent } from "react";
import { createPortal } from "react-dom";
import { focusRing } from "@/components/admin/ui";
import { Icon } from "@/components/icons/Icon";
import { TeamDot } from "./TeamDot";

export type PlayerOption = {
  id: string;
  name: string;
  photoUrl?: string | null;
  teamColor?: string | null;
  teamName?: string | null;
  subtitle?: string;
};

type BaseProps = {
  options: PlayerOption[];
  label?: string;
  placeholder?: string;
  emptyLabel?: string;
  disabled?: boolean;
  id?: string;
  ariaLabel?: string;
};

export type PlayerSelectProps =
  | (BaseProps & { mode: "single"; value: string; onChange: (value: string) => void })
  | (BaseProps & { mode: "multi"; value: string[]; onChange: (value: string[]) => void });

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = parts[0][0] ?? "";
  const last = parts.length > 1 ? parts[parts.length - 1][0] ?? "" : "";
  return `${first}${last}`.toUpperCase().slice(0, 2);
}

function PlayerAvatar({ name, photoUrl, small = false }: { name: string; photoUrl?: string | null; small?: boolean }) {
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

/** Só a bolinha da cor + rótulo para leitor de tela (nunca "(Verde)" visível). */
function OptionTeam({ option, size = 10 }: { option: PlayerOption; size?: number }) {
  if (!option.teamColor && !option.teamName) return null;
  return <TeamDot team={{ color: option.teamColor ?? null, name: option.teamName ?? "" }} size={size} showLabel={false} className="shrink-0" />;
}

const PANEL_GAP = 4;
const VIEWPORT_MARGIN = 8;
const MAX_PANEL_HEIGHT = 320;

type PanelPosition = { top: number; left: number; width: number; maxHeight: number; placement: "top" | "bottom" };

/**
 * Seletor de jogadores do Design System (single/multi).
 * O painel abre em um portal com `position: fixed` para não ser cortado por cards;
 * teclado: setas/Home/End navegam, Esc fecha devolvendo o foco ao gatilho.
 */
export function PlayerSelect(props: PlayerSelectProps) {
  const { options, label, placeholder, emptyLabel, disabled = false, id, ariaLabel } = props;
  const generatedId = useId();
  const triggerId = id ?? generatedId;
  const panelId = `${triggerId}-listbox`;
  const labelId = `${triggerId}-label`;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [position, setPosition] = useState<PanelPosition>({ top: 0, left: 0, width: 280, maxHeight: MAX_PANEL_HEIGHT, placement: "bottom" });

  useEffect(() => setMounted(true), []);

  const selectedSingle = props.mode === "single" ? options.find((option) => option.id === props.value) ?? null : null;
  const selectedMulti =
    props.mode === "multi"
      ? props.value.map((value) => options.find((option) => option.id === value)).filter((option): option is PlayerOption => Boolean(option))
      : [];

  const summaryText =
    props.mode === "single"
      ? selectedSingle?.name ?? placeholder ?? emptyLabel ?? "Selecione"
      : selectedMulti.length > 0
        ? selectedMulti.map((option) => option.name).join(", ")
        : emptyLabel ?? placeholder ?? "Selecione";
  const buttonLabel = ariaLabel ?? (label ? `${label}: ${summaryText}` : undefined);
  const clearSelected = props.mode === "single" ? !selectedSingle : selectedMulti.length === 0;

  const close = useCallback((returnFocus = false) => {
    setOpen(false);
    if (returnFocus) triggerRef.current?.focus();
  }, []);

  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);

  const updatePosition = useCallback(() => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const viewportHeight = window.innerHeight || 768;
    const belowTop = rect.bottom + PANEL_GAP;
    const spaceBelow = Math.max(0, viewportHeight - belowTop - VIEWPORT_MARGIN);
    const aboveBottom = rect.top - PANEL_GAP;
    const spaceAbove = Math.max(0, aboveBottom - VIEWPORT_MARGIN);
    const contentHeight = panelRef.current?.scrollHeight ?? 0;
    const desiredHeight = contentHeight > 0 ? Math.min(contentHeight, MAX_PANEL_HEIGHT) : MAX_PANEL_HEIGHT;
    const placement = spaceBelow < desiredHeight && spaceAbove > spaceBelow ? "top" : "bottom";
    const available = placement === "top" ? spaceAbove : spaceBelow;
    const maxHeight = Math.max(0, Math.min(MAX_PANEL_HEIGHT, available));
    const effectiveHeight = Math.min(desiredHeight, maxHeight);
    const top = placement === "top" ? Math.max(VIEWPORT_MARGIN, aboveBottom - effectiveHeight) : belowTop;
    setPosition({
      top,
      left: rect.left,
      width: Math.max(rect.width, 220),
      maxHeight,
      placement,
    });
  }, []);

  useEffect(() => {
    if (!open || !mounted) return;
    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [open, mounted, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close(true);
        return;
      }
      if (event.key === "Tab") {
        // Fecha o portal; só devolve o foco ao gatilho se o foco/alvo estava dentro do PlayerSelect.
        // Se outro elemento externo está focado, o Tab padrão segue dele e não roubamos o foco.
        const active = document.activeElement;
        const target = event.target instanceof Node ? event.target : null;
        const focusInside =
          (active !== null && (triggerRef.current?.contains(active) || panelRef.current?.contains(active))) ||
          (target !== null && (triggerRef.current?.contains(target) || panelRef.current?.contains(target)));
        close(Boolean(focusInside));
      }
    };
    const onOutside = (event: Event) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      close(false);
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onOutside);
    document.addEventListener("touchstart", onOutside);
    document.addEventListener("click", onOutside);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onOutside);
      document.removeEventListener("touchstart", onOutside);
      document.removeEventListener("click", onOutside);
    };
  }, [open, close]);

  useEffect(() => {
    if (!open || !mounted) return;
    const panel = panelRef.current;
    if (!panel) return;
    const preferred =
      panel.querySelector<HTMLElement>('[role="option"][aria-selected="true"]') ?? panel.querySelector<HTMLElement>('[role="option"]');
    preferred?.focus();
  }, [open, mounted]);

  const choose = (optionId: string) => {
    if (disabled) return;
    if (props.mode === "single") {
      props.onChange(optionId);
      close(true);
      return;
    }
    const next = props.value.includes(optionId) ? props.value.filter((value) => value !== optionId) : [...props.value, optionId];
    props.onChange(next);
  };

  const remove = (optionId: string) => {
    if (disabled || props.mode !== "multi") return;
    props.onChange(props.value.filter((value) => value !== optionId));
  };

  const clear = () => {
    if (disabled) return;
    if (props.mode === "single") {
      props.onChange("");
      close(true);
      return;
    }
    props.onChange([]);
  };

  const isSelected = (optionId: string) => (props.mode === "single" ? props.value === optionId : props.value.includes(optionId));

  const onTriggerKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "ArrowDown" && !disabled) {
      event.preventDefault();
      setOpen(true);
    }
  };

  const onPanelKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    const panel = panelRef.current;
    if (!panel) return;
    const items = Array.from(panel.querySelectorAll<HTMLElement>('[role="option"]'));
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

  const optionClass = (selected: boolean) =>
    [
      "flex w-full items-center gap-2 rounded-control border px-2 py-2 text-left text-body transition-colors duration-fast ease-standard",
      selected ? "border-action-primary bg-selected text-fg" : "border-transparent text-fg-secondary hover:bg-raised hover:text-fg",
      focusRing,
    ].join(" ");

  const panel =
    open && mounted
      ? createPortal(
          <div
            ref={panelRef}
            id={panelId}
            role="listbox"
            aria-label={ariaLabel ?? label ?? "Jogadores"}
            aria-multiselectable={props.mode === "multi"}
            data-placement={position.placement}
            onKeyDown={onPanelKeyDown}
            className="fa-menu-in fixed z-50 overflow-y-auto rounded-card border border-line-subtle bg-card p-1 shadow-elevation-3"
            style={{ top: position.top, left: position.left, width: position.width, maxHeight: position.maxHeight }}
          >
            {emptyLabel !== undefined ? (
              <button type="button" role="option" aria-selected={clearSelected} onClick={clear} className={optionClass(clearSelected)}>
                <span
                  aria-hidden="true"
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-dashed border-line-control text-fg-muted"
                >
                  <Icon name="close" size={16} />
                </span>
                <span className="min-w-0 flex-1 truncate">{emptyLabel}</span>
                {clearSelected ? <Icon name="check" size={18} className="ml-auto shrink-0 text-fg-brand" /> : null}
              </button>
            ) : null}
            {options.length === 0 ? <p className="px-3 py-2 text-body text-fg-muted">Nenhum jogador disponível.</p> : null}
            {options.map((option) => {
              const selected = isSelected(option.id);
              return (
                <button
                  key={option.id}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => choose(option.id)}
                  className={optionClass(selected)}
                >
                  <PlayerAvatar name={option.name} photoUrl={option.photoUrl} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate text-body-strong text-fg">{option.name}</span>
                      <OptionTeam option={option} />
                    </span>
                    {option.subtitle ? <span className="truncate text-caption text-fg-secondary">{option.subtitle}</span> : null}
                  </span>
                  {selected ? <Icon name="check" size={18} className="ml-auto shrink-0 text-fg-brand" /> : null}
                </button>
              );
            })}
          </div>,
          document.body,
        )
      : null;

  return (
    <div className="flex flex-col gap-1">
      {label ? (
        <label id={labelId} htmlFor={triggerId} className="text-label text-fg-secondary">
          {label}
        </label>
      ) : null}
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={buttonLabel}
        onClick={() => {
          if (!disabled) setOpen((value) => !value);
        }}
        onKeyDown={onTriggerKeyDown}
        className={[
          "flex min-h-touch w-full items-center justify-between gap-2 rounded-control border bg-subtle px-3 py-2 text-left text-body-lg text-fg transition-colors duration-fast ease-standard",
          open ? "border-line-focus" : "border-line-control hover:border-fg-secondary",
          "disabled:cursor-not-allowed disabled:opacity-50",
          focusRing,
        ].join(" ")}
      >
        {props.mode === "single" ? (
          selectedSingle ? (
            <span className="flex min-w-0 flex-1 items-center gap-2">
              <PlayerAvatar name={selectedSingle.name} photoUrl={selectedSingle.photoUrl} small />
              <span className="truncate text-fg">{selectedSingle.name}</span>
              <OptionTeam option={selectedSingle} />
            </span>
          ) : (
            <span className="min-w-0 flex-1 truncate text-fg-placeholder">{placeholder ?? emptyLabel ?? "Selecione"}</span>
          )
        ) : selectedMulti.length > 0 ? (
          <span className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
            {selectedMulti.map((option) => (
              <span
                key={option.id}
                data-chip
                className="inline-flex max-w-full items-center gap-1 rounded-badge border border-line-subtle bg-raised px-1.5 py-0.5 text-label text-fg"
              >
                <PlayerAvatar name={option.name} photoUrl={option.photoUrl} small />
                <span className="max-w-[10rem] truncate">{option.name}</span>
                <OptionTeam option={option} size={8} />
                <span
                  role="button"
                  tabIndex={disabled ? -1 : 0}
                  aria-label={`Remover ${option.name}`}
                  className="inline-flex items-center justify-center rounded-full text-fg-secondary hover:text-fg"
                  onClick={(event: ReactMouseEvent<HTMLSpanElement>) => {
                    event.stopPropagation();
                    remove(option.id);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      event.stopPropagation();
                      remove(option.id);
                    }
                  }}
                >
                  <Icon name="close" size={14} />
                </span>
              </span>
            ))}
          </span>
        ) : (
          <span className="min-w-0 flex-1 truncate text-fg-placeholder">{emptyLabel ?? placeholder ?? "Selecione"}</span>
        )}
        <Icon
          name="expand_more"
          size={20}
          className={["shrink-0 text-fg-muted transition-transform duration-fast", open ? "rotate-180" : ""].join(" ")}
        />
      </button>
      {panel}
    </div>
  );
}
