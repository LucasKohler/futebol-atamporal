import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { INSTALL_DISMISS_KEY } from "@/lib/notifications";
import { SessionProvider } from "@/lib/useSession";
import "./globals.css";

// Empty = same-origin `/api/*` via Next.js rewrites; set NEXT_PUBLIC_API_URL only for direct API calls.
const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "";

// Design system (references/stitch-export-2026-12): Barlow Condensed para o "esportivo" (títulos, placar, números),
// Inter para a interface, Permanent Marker só em pinceladas de marca, Roboto Mono só para o código Pix.
// WOFF2 Latin versionados em ./fonts: o build não depende de fontes remotas do Google.
const inter = localFont({
  src: "./fonts/inter/inter-latin.woff2",
  weight: "400 800",
  variable: "--font-inter",
});
const barlow = localFont({
  src: [
    { path: "./fonts/barlow-condensed/barlow-condensed-700-latin.woff2", weight: "700", style: "normal" },
    { path: "./fonts/barlow-condensed/barlow-condensed-800-latin.woff2", weight: "800", style: "normal" },
    { path: "./fonts/barlow-condensed/barlow-condensed-700-latin-italic.woff2", weight: "700", style: "italic" },
    { path: "./fonts/barlow-condensed/barlow-condensed-800-latin-italic.woff2", weight: "800", style: "italic" },
  ],
  variable: "--font-barlow",
});
const marker = localFont({ src: "./fonts/permanent-marker/permanent-marker-400-latin.woff2", weight: "400", preload: false, variable: "--font-marker" });
const mono = localFont({ src: "./fonts/roboto-mono/roboto-mono-400-latin.woff2", weight: "400", preload: false, variable: "--font-roboto-mono" });

export const metadata: Metadata = {
  title: "Futebol Atemporal",
  description: "Administração de partidas recorrentes de futebol casual",
  applicationName: "Futebol Atemporal",
  // iOS: modo tela cheia ao abrir pela Tela de Início (pré-requisito do push no iPhone, iOS 16.4+).
  appleWebApp: { capable: true, title: "FutAtemporal", statusBarStyle: "black-translucent" },
  icons: {
    icon: [
      { url: "/icons/icon-192.png?v=2", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png?v=2", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png?v=2", sizes: "180x180", type: "image/png" }],
  },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#0a0a0b",
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
};

/**
 * Primeiro script do <body>: roda durante o parse, antes do primeiro paint. O banner de instalação
 * faz parte do HTML estático (para o hero não descer só quando a hidratação chega); aqui o convite
 * é escondido antes de qualquer frame para quem já dispensou, está em standalone ou usa navegador
 * sem instalação. No Safari iOS elegível, marca o <html> com `fa-install-banner-ios`: o CSS troca
 * a instrução de Chromium pela do iOS ainda no HTML estático, sem o script tocar no DOM do banner
 * (que continua do React) — assim o primeiro frame já ensina Compartilhar → Início. A elegibilidade
 * espelha `InstallAppBanner` (isInstallPromptBrowser/detectPlatform) e a dispensa usa a mesma
 * chave/preferência local — mantenha as duas leituras em sincronia.
 */
const INSTALL_BANNER_PREPAINT = `(function () {
  var off = false;
  var isIosSafari = false;
  try {
    var standalone = (typeof window.matchMedia === "function" && window.matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true;
    if (standalone) off = true;
  } catch (error) {}
  if (!off) {
    try {
      var until = Number(window.localStorage.getItem(${JSON.stringify(INSTALL_DISMISS_KEY)}));
      if (isFinite(until) && until > Date.now()) off = true;
    } catch (error) {}
  }
  if (!off) {
    var ua = navigator.userAgent || "";
    var isIos = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && (navigator.maxTouchPoints || 0) > 1);
    isIosSafari = isIos && /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|GSA/i.test(ua);
    var chromium = !isIos && (("onbeforeinstallprompt" in window) || /Chrome[/]|Chromium[/]|Edg[/]/.test(ua));
    off = !isIosSafari && !chromium;
  }
  if (off) document.documentElement.classList.add("fa-install-banner-off");
  else if (isIosSafari) document.documentElement.classList.add("fa-install-banner-ios");
})();`;

/**
 * Segundo script do <body>, ainda antes da hidratação: dispara o bootstrap da Home em paralelo ao
 * carregamento do JS. O handler fica em `window.__faHomeBootstrap` para o SessionProvider consumir
 * uma única vez e hidratar o cache por aba. Telas de autenticação/configuração inicial ficam de
 * fora; 401 não hidrata nada e o app segue para o Login normalmente.
 */
const HOME_BOOTSTRAP_PATH = "/api/home/bootstrap";
const HOME_BOOTSTRAP_PRELOAD = `(function () {
  try {
    var path = (window.location && window.location.pathname) || "";
    var blocked = path === "/login" || path.indexOf("/login/") === 0 ||
      path === "/cadastro" || path.indexOf("/cadastro/") === 0 ||
      path === "/configuracao-inicial" || path.indexOf("/configuracao-inicial/") === 0;
    if (blocked || window.__faHomeBootstrap) return;
    var request = fetch(${JSON.stringify(API_BASE)} + ${JSON.stringify(HOME_BOOTSTRAP_PATH)}, { credentials: "include", cache: "no-store" });
    if (request && typeof request.catch === "function") request.catch(function () {});
    window.__faHomeBootstrap = request;
  } catch (error) {}
})();`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    // O script abaixo marca <html> antes da hidratação (como um tema): sem suppressHydrationWarning
    // o React avisaria de atributo extra que ele mesmo não escreveu.
    <html lang="pt-BR" suppressHydrationWarning>
      <body className={`${inter.variable} ${barlow.variable} ${marker.variable} ${mono.variable} bg-page font-sans text-fg antialiased`}>
        <script dangerouslySetInnerHTML={{ __html: INSTALL_BANNER_PREPAINT }} />
        <script dangerouslySetInnerHTML={{ __html: HOME_BOOTSTRAP_PRELOAD }} />
        <SessionProvider>{children}</SessionProvider>
      </body>
    </html>
  );
}
