// @vitest-environment jsdom
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * app-performance / ui-motion: cada tela do admin mostra skeleton no primeiro frame e nunca
 * o texto "Carregando…". As APIs ficam pendentes de propósito — é o pior caso (cold start).
 */

const apiMock = vi.hoisted(() => {
  const pending = () => new Promise<never>(() => undefined);
  return {
    // Central
    upcomingMatch: vi.fn(pending),
    getDraw: vi.fn(pending),
    listPlayers: vi.fn(pending),
    listPayments: vi.fn(pending),
    pixOverview: vi.fn(pending),
    transitionMatch: vi.fn(),
    updateMatch: vi.fn(),
    // Elenco / fila / aberturas / notificações / sorteio / súmula
    listMembers: vi.fn(pending),
    setNickname: vi.fn(),
    setRatings: vi.fn(),
    setMemberStatus: vi.fn(),
    addMember: vi.fn(),
    resetPlayerPassword: vi.fn(),
    moveWaitlist: vi.fn(),
    registrationSchedule: vi.fn(pending),
    openNow: vi.fn(),
    readNotification: vi.fn(),
    adminNotificationSummary: vi.fn(pending),
    adminCampaigns: vi.fn(pending),
    adminNotificationPreview: vi.fn(),
    adminQuickReminder: vi.fn(),
    adminBroadcast: vi.fn(),
    listMatches: vi.fn(pending),
    getLive: vi.fn(pending),
    getRound: vi.fn(pending),
    closeLiveDay: vi.fn(),
    correctRoundV2: vi.fn(),
    createDraw: vi.fn(),
    confirmDraw: vi.fn(),
    swapPlayers: vi.fn(),
    // Financeiro
    paymentSettings: vi.fn(pending),
    ensurePeriod: vi.fn(pending),
    upsertPayment: vi.fn(),
    matchFees: vi.fn(pending),
    matchFines: vi.fn(pending),
    updateMatchFee: vi.fn(),
    reconcilePix: vi.fn(),
    createMembershipPix: vi.fn(),
    verifyPix: vi.fn(),
  };
});

vi.mock("@/lib/api", () => ({
  api: apiMock,
  ApiError: class ApiError extends Error {
    status = 0;
    code?: string;
  },
}));

vi.mock("@/lib/useSession", () => ({
  useSession: () => ({
    user: { id: "u1", displayName: "Admin", registeredName: "Admin", nickname: null, playerProfileId: "p1", memberships: [], phone: "11999990000" },
    group: { id: "g1", name: "Pelada", slug: "pelada", timeZoneId: "America/Sao_Paulo", role: "Admin" },
    loading: false,
    error: null,
    isAdmin: true,
    refresh: vi.fn(),
    applyUser: vi.fn(),
  }),
  matchStatusLabel: (status: string) => status,
  registrationStatusLabel: (status: string | null | undefined) => status ?? "Não inscrito",
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/admin",
}));

vi.mock("@/components/admin/AdminShell", () => ({
  AdminShell: ({ children, title }: { children: ReactNode; title?: string }) => (
    <div>
      {title ? <h1>{title.toUpperCase()}</h1> : null}
      {children}
    </div>
  ),
}));

import AdminHubPage from "./page";
import ElencoPage from "./elenco/page";
import ReordenarFilaPage from "./fila/page";
import AberturasPage from "./aberturas/page";
import MensalidadesPage from "./mensalistas/page";
import AdminNotificacoesPage from "./notificacoes/page";
import RegistroPage from "./registro/page";
import SorteioPage from "./sorteio/page";

afterEach(cleanup);

const SCREENS: {
  name: string;
  element: ReactNode;
  skeleton: string | RegExp;
  /** Critério de formato: falha no SkeletonCard genérico (título + linhas). */
  format?: (status: HTMLElement) => void;
}[] = [
  { name: "Central do admin", element: <AdminHubPage />, skeleton: "Carregando a rodada" },
  { name: "Elenco & Notas", element: <ElencoPage />, skeleton: "Carregando elenco" },
  { name: "Reordenar fila", element: <ReordenarFilaPage />, skeleton: "Carregando a fila" },
  { name: "Aberturas da lista", element: <AberturasPage />, skeleton: "Carregando a configuração" },
  {
    name: "Mensalidades & Pix",
    element: <MensalidadesPage />,
    skeleton: "Carregando mensalidades",
    format: (status) => {
      // Resumo (2 cartões) + linhas no formato do PaymentRow; o SkeletonCard antigo não tem nenhum.
      expect(status.querySelectorAll("[data-skeleton-summary]")).toHaveLength(2);
      expect(status.querySelectorAll("[data-skeleton-row]").length).toBeGreaterThanOrEqual(4);
      expect(status.querySelectorAll("li[data-skeleton-row]").length).toBeGreaterThanOrEqual(4);
    },
  },
  { name: "Notificações do admin", element: <AdminNotificacoesPage />, skeleton: "Carregando notificações" },
  { name: "Súmula do dia", element: <RegistroPage />, skeleton: "Carregando dias de pelada" },
  { name: "Sorteio 3 cores", element: <SorteioPage />, skeleton: "Carregando sorteio" },
];

describe("Telas do admin carregando", () => {
  for (const target of SCREENS) {
    it(`${target.name}: skeleton no formato da tela, sem "Carregando…"`, async () => {
      render(target.element);

      const status = await screen.findByRole("status", { name: target.skeleton });
      expect(status.getAttribute("aria-busy")).toBe("true");
      target.format?.(status);
      expect(screen.queryByText(/Carregando/)).toBeNull();
    });
  }

  it("Vínculos: lista no formato final com nome, selo e ação", async () => {
    render(<MensalidadesPage />);
    await screen.findByRole("status", { name: "Carregando mensalidades" });

    fireEvent.click(screen.getByRole("tab", { name: /Vínculos/ }));

    const status = await screen.findByRole("status", { name: "Carregando vínculos" });
    expect(status.getAttribute("aria-busy")).toBe("true");
    expect(status.querySelectorAll("li[data-skeleton-row]")).toHaveLength(4);
    expect(screen.queryByText(/Carregando…/)).toBeNull();
  });

  it("Diárias e Pix também mostram carregamento em vez de tela vazia", async () => {
    render(<MensalidadesPage />);
    await screen.findByRole("status", { name: "Carregando mensalidades" });

    fireEvent.click(screen.getByRole("tab", { name: "Diárias" }));
    expect(await screen.findByRole("status", { name: "Carregando diárias da rodada" })).toBeTruthy();

    fireEvent.click(screen.getByRole("tab", { name: "Pix" }));
    expect(await screen.findByRole("status", { name: "Carregando transações Pix" })).toBeTruthy();
  });
});
