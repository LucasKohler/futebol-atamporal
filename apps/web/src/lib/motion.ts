/**
 * Regras de movimento da revisão de 27/11 (decisões do Lucas):
 * - o dado muda na hora; a animação só acompanha;
 * - nada na Súmula passa de 300 ms (pulso e cascata foram encurtados para caber);
 * - vibração após o gol é opcional e nunca a única confirmação (o aviso "Gol de X" continua);
 * - com menos movimento, o CSS zera durações e atrasos; o estado muda direto.
 */

/** Teto de qualquer animação da Súmula e do jogo (ms). */
export const SUMULA_MAX_MS = 300;
/** Duração de cada item (= duration-base). */
export const BASE_MS = 200;
/** Intervalo entre itens da cascata (times sorteados). */
export const STAGGER_STEP_MS = 40;

/** Durações do design system de movimento (ms), incluindo os tokens de loop e cascata. */
export const MOTION_MS = {
  instant: 80,
  fast: 120,
  base: 200,
  slow: 280,
  exit: 160,
  celebrate: 480,
  ambient: 2400,
  shimmer: 1400,
  stagger: 40,
} as const;

/** `emphasis` só pode ser usada em durações de 200 ms ou mais. */
export function canUseEmphasis(durationMs: number): boolean {
  return durationMs >= MOTION_MS.base;
}

/**
 * Atrasos da cascata (0, 40, 80…), limitados para que atraso + 200 ms caiba no teto de 300 ms da Súmula.
 * O limite também protege listas longas: a partir do 4º item o atraso para de crescer.
 */
export function cascadeDelays(count: number): number[] {
  const total = Math.max(0, Math.floor(count));
  return Array.from({ length: total }, (_, index) =>
    staggerDelayMs(index, MOTION_MS.stagger, MOTION_MS.base, SUMULA_MAX_MS),
  );
}

export type MotionEasing = "standard" | "enter" | "exit" | "emphasis";

export type MotionKind =
  | "press"
  | "hover"
  | "sheet-open"
  | "sheet-close"
  | "toast-in"
  | "toast-out"
  | "menu-open"
  | "menu-close"
  | "stage"
  | "celebrate"
  | "score"
  | "cascade"
  | "nav-capsule";

export type MotionTransition = {
  durationMs: number;
  easing: MotionEasing;
  fadeOnly: boolean;
};

const MOTION_TABLE: Record<MotionKind, { durationMs: number; easing: MotionEasing }> = {
  press: { durationMs: MOTION_MS.fast, easing: "standard" },
  hover: { durationMs: MOTION_MS.instant, easing: "standard" },
  "sheet-open": { durationMs: MOTION_MS.slow, easing: "enter" },
  "sheet-close": { durationMs: MOTION_MS.exit, easing: "exit" },
  "toast-in": { durationMs: MOTION_MS.base, easing: "enter" },
  "toast-out": { durationMs: MOTION_MS.exit, easing: "exit" },
  "menu-open": { durationMs: MOTION_MS.fast, easing: "enter" },
  "menu-close": { durationMs: MOTION_MS.instant, easing: "exit" },
  stage: { durationMs: MOTION_MS.slow, easing: "emphasis" },
  celebrate: { durationMs: MOTION_MS.celebrate, easing: "emphasis" },
  score: { durationMs: MOTION_MS.base, easing: "standard" },
  cascade: { durationMs: MOTION_MS.base, easing: "emphasis" },
  "nav-capsule": { durationMs: MOTION_MS.base, easing: "standard" },
};

/**
 * Transição de um momento do app. Com menos movimento, todo momento vira fade de 120 ms (`duration/fast`)
 * com `ease/standard`, sem deslocamento nem escala.
 */
export function transitionFor(kind: MotionKind, reduced: boolean): MotionTransition {
  if (reduced) {
    return { durationMs: MOTION_MS.fast, easing: "standard", fadeOnly: true };
  }
  return { ...MOTION_TABLE[kind], fadeOnly: false };
}

/** Contrato mínimo de sessionStorage (ou qualquer store com a mesma forma). */
export type MotionStore = {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
};

/** Chave da etapa da Home usada para decidir se o Hero anima. */
export const HERO_STAGE_STORAGE_KEY = "fa-hero-stage";

/**
 * Hero anima na primeira abertura da sessão e quando a etapa muda. Sem storage (ou com storage bloqueado),
 * anima sempre e nunca lança. A etapa é gravada para a próxima chamada.
 */
export function shouldAnimateHero(store: MotionStore | null, stageKey: string): boolean {
  if (!store) return true;
  try {
    const changed = store.getItem(HERO_STAGE_STORAGE_KEY) !== stageKey;
    store.setItem(HERO_STAGE_STORAGE_KEY, stageKey);
    return changed;
  } catch {
    return true;
  }
}

/** Direção da troca do placar: o número novo entra de baixo (gol) ou de cima (gol desfeito). */
export function scoreDirection(prev: number | undefined, next: number): "up" | "down" | null {
  if (prev === undefined || prev === next) return null;
  return next > prev ? "up" : "down";
}

/**
 * Atraso do item `index` na cascata. Limitado para que atraso + duração caiba no teto de 300 ms,
 * mesmo com muitos jogadores.
 */
export function staggerDelayMs(index: number, step = STAGGER_STEP_MS, durationMs = BASE_MS, maxTotalMs = SUMULA_MAX_MS): number {
  const cap = Math.max(0, maxTotalMs - durationMs);
  return Math.min(Math.max(0, index) * step, cap);
}

type VibratingNavigator = { vibrate?: (pattern: number | number[]) => boolean };

/**
 * Vibração curta (10 ms) depois do gol, só onde existir. Opcional e silenciosa: nunca lança e não substitui
 * a confirmação visual. Retorna se o navegador aceitou.
 */
export function vibrateGoal(nav: VibratingNavigator | undefined = typeof navigator !== "undefined" ? (navigator as VibratingNavigator) : undefined): boolean {
  try {
    if (!nav || typeof nav.vibrate !== "function") return false;
    return nav.vibrate(10) === true;
  } catch {
    return false;
  }
}
