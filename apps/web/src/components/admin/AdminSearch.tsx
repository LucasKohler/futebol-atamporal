"use client";

import { useId } from "react";
import { Icon } from "@/components/icons/Icon";
import { focusRing } from "./ui";

/** Campo de busca com rótulo visível e botão de limpar. */
export function AdminSearch({
  label,
  value,
  onChange,
  placeholder,
  resultCount,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  /** Quando informado, anuncia a quantidade de resultados. */
  resultCount?: number;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-label text-fg-secondary">
        {label}
      </label>
      <div className="relative">
        <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-fg-muted" />
        <input
          id={id}
          type="search"
          value={value}
          placeholder={placeholder}
          autoComplete="off"
          onChange={(e) => onChange(e.target.value)}
          className={`min-h-touch w-full rounded-full border border-line-subtle bg-card py-2 pl-10 pr-24 text-body text-fg placeholder:text-fg-placeholder focus:border-fg-brand ${focusRing}`}
        />
        {value ? (
          <button
            type="button"
            onClick={() => onChange("")}
            className={`absolute right-1 top-1/2 min-h-touch -translate-y-1/2 rounded-full px-3 text-label text-fg-secondary underline hover:text-fg ${focusRing}`}
          >
            Limpar
          </button>
        ) : null}
      </div>
      {resultCount !== undefined ? (
        <p aria-live="polite" className="text-label text-fg-muted">
          {resultCount === 1 ? "1 resultado" : `${resultCount} resultados`}
        </p>
      ) : null}
    </div>
  );
}

/** Chips de filtro de escolha única (botões com aria-pressed). */
export function AdminFilterChips<T extends string>({
  label,
  options,
  value,
  onChange,
  counts,
}: {
  label: string;
  options: { id: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  counts?: Partial<Record<T, number>>;
}) {
  return (
    <div role="group" aria-label={label} className="flex gap-2 overflow-x-auto pb-1">
      {options.map((o) => {
        const active = o.id === value;
        const count = counts?.[o.id];
        return (
          <button
            key={o.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(o.id)}
            className={`min-h-touch shrink-0 rounded-full border px-4 text-label ${
              active ? "border-action bg-action text-fg-on-brand shadow-glow-active" : "border-line-control bg-subtle text-fg hover:bg-raised"
            } ${focusRing}`}
          >
            {o.label}
            {count !== undefined ? <span className="ml-1 opacity-80">({count})</span> : null}
          </button>
        );
      })}
    </div>
  );
}
