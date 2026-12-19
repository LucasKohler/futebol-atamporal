import type { Config } from "tailwindcss";

/**
 * Tema = tokens do Design System escuro/dourado (variáveis CSS em src/app/globals.css; ver docs/DESIGN.md).
 * Só nomes semânticos: page, card, subtle, raised, selected, fg-*, line-*, action-*, focus,
 * success/warning/danger/info-*, team-*, podium-*. Os aliases Material 3 foram removidos (15.1).
 */
const v = (name: string) => `var(--${name})`;

const config: Config = {
  content: ["./src/components/**/*.{js,ts,jsx,tsx,mdx}", "./src/app/**/*.{js,ts,jsx,tsx,mdx}", "./src/lib/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Semânticos (DS)
        page: v("bg-page"),
        card: v("surface"),
        subtle: v("surface-subtle"),
        selected: v("surface-selected"),
        raised: v("surface-raised"),
        fg: {
          DEFAULT: v("text-primary"),
          secondary: v("text-secondary"),
          muted: v("text-muted"),
          placeholder: v("text-placeholder"),
          brand: v("text-brand"),
          "on-brand": v("text-on-brand"),
          "on-color": v("text-on-color"),
        },
        line: { subtle: v("border-subtle"), control: v("border-control"), focus: v("focus-ring") },
        focus: v("focus-ring"),
        action: { DEFAULT: v("action-primary"), primary: v("action-primary"), pressed: v("action-primary-pressed"), danger: v("action-danger") },
        success: { DEFAULT: v("success-text"), bg: v("success-bg") },
        warning: { DEFAULT: v("warning-text"), strong: v("warning-text-strong"), bg: v("warning-bg"), subtle: v("warning-subtle") },
        danger: { DEFAULT: v("danger-text"), strong: v("danger-text-strong"), bg: v("danger-bg") },
        info: { DEFAULT: v("info-text"), bg: v("info-bg") },
        team: {
          orange: v("team-orange"),
          "orange-text": v("team-orange-text"),
          red: v("team-red"),
          "red-text": v("team-red-text"),
          black: v("team-black"),
          green: v("team-green"),
          "green-text": v("team-green-text"),
        },
        podium: { gold: v("podium-gold"), silver: v("podium-silver"), bronze: v("podium-bronze") },
        scrim: v("scrim"),
      },
      fontFamily: {
        sans: ["var(--font-inter)", "system-ui", "sans-serif"],
        display: ["var(--font-barlow)", "var(--font-inter)", "system-ui", "sans-serif"],
        marker: ["var(--font-marker)", "cursive"],
        mono: ["var(--font-roboto-mono)", "ui-monospace", "monospace"],
      },
      fontSize: {
        subtitle: ["16px", { lineHeight: "24px", fontWeight: "600" }],
        "body-lg": ["16px", { lineHeight: "24px", fontWeight: "400" }],
        caption: ["12px", { lineHeight: "16px", letterSpacing: "0.6px", fontWeight: "400" }],
        // Escala do design system (Barlow: use com font-display; Inter é o padrão).
        "display-score": ["47px", { lineHeight: "47px", fontWeight: "800" }],
        "display-screen": ["33px", { lineHeight: "34px", letterSpacing: "0.5px", fontWeight: "800" }],
        "display-card": ["23px", { lineHeight: "26px", letterSpacing: "1px", fontWeight: "700" }],
        "display-hero": ["32px", { lineHeight: "32px", letterSpacing: "0.5px", fontWeight: "800" }],
        "display-brand": ["21px", { lineHeight: "24px", letterSpacing: "2px", fontWeight: "800" }],
        "display-stat": ["26px", { lineHeight: "28px", fontWeight: "800" }],
        brush: ["42px", { lineHeight: "44px", letterSpacing: "1px", fontWeight: "400" }],
        "title-lg": ["28px", { lineHeight: "36px", letterSpacing: "-0.28px", fontWeight: "600" }],
        title: ["20px", { lineHeight: "28px", fontWeight: "600" }],
        body: ["14px", { lineHeight: "20px", fontWeight: "400" }],
        "body-strong": ["14px", { lineHeight: "20px", fontWeight: "600" }],
        button: ["14px", { lineHeight: "20px", fontWeight: "600" }],
        label: ["12px", { lineHeight: "16px", letterSpacing: "0.6px", fontWeight: "600" }],
        overline: ["10px", { lineHeight: "12px", letterSpacing: "0.5px", fontWeight: "800" }],
        code: ["14px", { lineHeight: "20px", fontWeight: "400" }],
      },
      maxWidth: { container: "1280px" },
      minHeight: { touch: v("touch-min"), "touch-game": v("touch-game") },
      minWidth: { touch: v("touch-min"), "touch-game": v("touch-game") },
      spacing: {
        xs: "4px",
        sm: "8px",
        md: "16px",
        lg: "24px",
        xl: "40px",
        "page-mobile": "24px",
        "page-desktop": "40px",
      },
      borderRadius: {
        // Legado: rounded-xl foi sobrescrito para 24px; telas novas usam badge/control/card.
        xl: "1.5rem",
        badge: v("radius-sm"),
        control: v("radius-md"),
        card: v("radius-lg"),
      },
      // Revisão 27/11: sombras, duração e curvas como tokens (variáveis em globals.css).
      boxShadow: {
        "elevation-0": v("elevation-0"),
        "elevation-1": v("elevation-1"),
        "elevation-2": v("elevation-2"),
        "elevation-3": v("elevation-3"),
        "elevation-sheet": v("elevation-sheet"),
        "elevation-bar": v("elevation-bar"),
        "elevation-bar-top": v("elevation-bar-top"),
        "glow-primary": v("glow-primary"),
        "glow-active": v("glow-active"),
        "glow-brand-ring": v("glow-brand-ring"),
      },
      transitionDuration: {
        instant: v("duration-instant"),
        fast: v("duration-fast"),
        base: v("duration-base"),
        slow: v("duration-slow"),
        exit: v("duration-exit"),
        celebrate: v("duration-celebrate"),
        ambient: v("duration-ambient"),
        shimmer: v("duration-shimmer"),
        stagger: v("duration-stagger"),
      },
      transitionTimingFunction: {
        standard: v("ease-standard"),
        enter: v("ease-enter"),
        exit: v("ease-exit"),
        emphasis: v("ease-emphasis"),
      },
      animation: {
        "score-in": "fa-score-in var(--duration-base) var(--ease-emphasis) both",
        "score-in-down": "fa-score-in-down var(--duration-base) var(--ease-emphasis) both",
        "team-pulse": "fa-team-pulse 280ms var(--ease-standard) 1",
        "sheet-in": "fa-sheet-in var(--duration-slow) var(--ease-enter) both",
        "scrim-in": "fa-fade-in var(--duration-slow) var(--ease-enter) both",
        "rise-in": "fa-rise-in var(--duration-base) var(--ease-enter) both",
        "toast-in": "fa-toast-in var(--duration-base) var(--ease-enter) both",
        "menu-in": "fa-menu-in var(--duration-fast) var(--ease-enter) both",
        "check-draw": "fa-check-draw var(--duration-celebrate) var(--ease-emphasis) both",
        "dot-pulse": "fa-dot-pulse 1s linear infinite",
      },
    },
  },
  plugins: [],
};

export default config;
