// Gera src/components/icons/iconPaths.ts com os paths SVG do Material Symbols Outlined (peso 400)
// só dos ícones usados no app. Rode: node scripts/gen-icons.mjs  (após mudar a lista abaixo).
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = join(dirname(require.resolve("@material-symbols/svg-400/package.json")), "outlined");
const here = dirname(fileURLToPath(import.meta.url));

/** Ícones de linha da UI (references/stitch-export-2026-12) + extras de estados do app. */
export const ICONS = [
  "account_balance_wallet", "add", "add_circle", "admin_panel_settings", "arrow_back", "arrow_downward", "arrow_forward",
  "arrow_upward", "calendar_month", "campaign", "cancel", "check", "check_circle", "chevron_left", "chevron_right",
  "close", "content_copy", "delete", "edit", "edit_notifications", "emoji_events", "error", "event", "expand_less",
  "expand_more", "format_list_bulleted", "group", "groups", "history", "home", "hourglass_top", "info",
  "install_mobile", "leaderboard", "location_on", "lock", "logout", "military_tech", "more_horiz", "more_vert",
  "notifications", "notifications_active", "notifications_off", "payments", "person", "person_add", "person_remove",
  "person_search", "qr_code_2", "radio_button_unchecked", "refresh", "remove", "schedule", "science", "scoreboard", "search", "search_off", "settings", "share", "shield",
  "shuffle", "sports", "sports_handball", "sports_soccer", "star", "swap_vert", "sync", "timer", "tune", "undo",
  "verified_user", "visibility", "visibility_off", "warning", "wifi_off",
];
/** Versões preenchidas (item ativo da barra inferior). */
export const FILLED = ["home", "sports_soccer", "leaderboard", "person", "notifications", "star", "check_circle"];

/** Nomes da referência que mudaram de arquivo no pacote. */
const FILE_ALIAS = {
  emoji_events: "trophy",
  expand_less: "keyboard_arrow_up",
  expand_more: "keyboard_arrow_down",
  install_mobile: "mobile_arrow_down",
};
const fileOf = (n, fill = false) => `${FILE_ALIAS[n] ?? n}${fill ? "-fill" : ""}.svg`;

function pathOf(file) {
  const svg = readFileSync(join(root, file), "utf8");
  const paths = [...svg.matchAll(/<path d="([^"]+)"/g)].map((m) => m[1]);
  if (!paths.length) throw new Error(`sem path em ${file}`);
  return paths.join(" ");
}

const entries = [
  ...ICONS.map((n) => [n, pathOf(fileOf(n))]),
  ...FILLED.map((n) => [`${n}-fill`, pathOf(fileOf(n, true))]),
];
const body = entries.map(([n, d]) => `  ${JSON.stringify(n)}: ${JSON.stringify(d)},`).join("\n");
const out = `// Gerado por scripts/gen-icons.mjs — não edite à mão.
// Material Symbols Outlined (peso 400, viewBox "0 -960 960 960"), Apache-2.0 © Google.
export const ICON_PATHS = {
${body}
} as const;

export type IconName = Exclude<keyof typeof ICON_PATHS, \`\${string}-fill\`>;
export type FilledIconName = keyof typeof ICON_PATHS extends infer K ? (K extends \`\${infer B}-fill\` ? B : never) : never;
`;
writeFileSync(join(here, "..", "src", "components", "icons", "iconPaths.ts"), out);
console.log(`${entries.length} ícones gerados`);
