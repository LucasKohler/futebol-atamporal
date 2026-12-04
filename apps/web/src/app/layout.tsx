import type { Metadata, Viewport } from "next";
import { Barlow_Condensed, Inter, Permanent_Marker, Roboto_Mono } from "next/font/google";
import { SessionProvider } from "@/lib/useSession";
import "./globals.css";

// Design system (references/stitch-export-2026-12): Barlow Condensed para o "esportivo" (títulos, placar, números),
// Inter para a interface, Permanent Marker só em pinceladas de marca, Roboto Mono só para o código Pix.
const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  weight: ["400", "600", "700", "800"],
});
const barlow = Barlow_Condensed({
  subsets: ["latin"],
  variable: "--font-barlow",
  weight: ["700", "800"],
  style: ["normal", "italic"],
});
const marker = Permanent_Marker({ subsets: ["latin"], variable: "--font-marker", weight: "400" });
const mono = Roboto_Mono({ subsets: ["latin"], variable: "--font-roboto-mono", weight: ["400"] });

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
