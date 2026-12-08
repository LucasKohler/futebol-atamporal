import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { SessionProvider } from "@/lib/useSession";
import "./globals.css";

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
const marker = localFont({ src: "./fonts/permanent-marker/permanent-marker-400-latin.woff2", weight: "400", variable: "--font-marker" });
const mono = localFont({ src: "./fonts/roboto-mono/roboto-mono-400-latin.woff2", weight: "400", variable: "--font-roboto-mono" });

export const metadata: Metadata = {
  title: "Futebol Atemporal",
  description: "Administração de partidas recorrentes de futebol casual",
  applicationName: "Futebol Atemporal",
  // iOS: modo tela cheia ao abrir pela Tela de Início (pré-requisito do push no iPhone, iOS 16.4+).
  appleWebApp: { capable: true, title: "FutAtemporal", statusBarStyle: "black-translucent" },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#0a0a0b",
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR">
      <body className={`${inter.variable} ${barlow.variable} ${marker.variable} ${mono.variable} bg-page font-sans text-fg antialiased`}>
        <SessionProvider>{children}</SessionProvider>
      </body>
    </html>
  );
}
