/**
 * Classes base (Button, campo, selo) do Design System — uma fonte só para todas as telas.
 * Alvos de toque ≥ 44 px (min-h-touch); modo jogo da súmula usa 56 px (min-h-touch-game).
 */
export const focusRing =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

const disabled = "disabled:cursor-not-allowed disabled:opacity-50";

/** Toque: escala 0,97 e volta em duration-instant (sem escala com menos movimento; ver globals.css). */
const press = "press";

/** Primário: a próxima ação da tela (no máximo um visível por tela/card). */
export const primaryButton = `${press} inline-flex min-h-touch items-center justify-center gap-2 rounded-full bg-action px-5 py-2 text-button text-fg-on-brand shadow-glow-primary transition-[background-color,box-shadow,filter] duration-instant ease-standard hover:brightness-110 active:bg-action-pressed ${disabled} ${focusRing}`;

/** Secundário: apoio ao lado do primário (borda border-control, 3:1). */
export const secondaryButton = `${press} inline-flex min-h-touch items-center justify-center gap-2 rounded-full border border-line-control bg-transparent px-5 py-2 text-button text-fg transition-colors duration-instant ease-standard hover:border-fg-secondary hover:bg-raised ${disabled} ${focusRing}`;

/** Perigo: só dentro de confirmação. */
export const dangerButton = `${press} inline-flex min-h-touch items-center justify-center gap-2 rounded-full bg-action-danger px-5 py-2 text-button text-fg-on-color hover:brightness-110 ${disabled} ${focusRing}`;

/** Fantasma: links de ajuda e ações de baixa importância. */
export const textButton = `inline-flex min-h-touch items-center gap-1 px-2 text-button text-fg-secondary hover:text-fg ${disabled} ${focusRing}`;

/** Modo jogo (súmula): 56 px e texto 16 px. */
export const gameButton = `${press} inline-flex min-h-touch-game items-center justify-center gap-2 rounded-full px-4 py-2 text-body-lg font-semibold ${disabled} ${focusRing}`;

export const inputClass = `min-h-touch rounded-control border border-line-control bg-subtle px-3 py-2 text-body-lg text-fg placeholder:text-fg-placeholder aria-[invalid=true]:border-danger ${focusRing}`;
