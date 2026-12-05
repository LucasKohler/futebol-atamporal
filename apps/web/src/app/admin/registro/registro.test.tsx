// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const apiMock = vi.hoisted(() => ({
  listMatches: vi.fn(),
  getLive: vi.fn(),
  getRound: vi.fn(),
  closeLiveDay: vi.fn(),
  correctRoundV2: vi.fn(),
}));

const sessionMock = vi.hoisted(() => ({
  group: { id: "group-1", name: "Futebol Atemporal", slug: "futebol-atemporal", timeZoneId: "America/Sao_Paulo", role: "Admin" },
  user: null,
  loading: false,
  error: null,
  isAdmin: true,
  refresh: vi.fn(),
  applyUser: vi.fn(),
}));

vi.mock("@/lib/api", () => ({
  api: apiMock,
  ApiError: class ApiError extends Error {},
}));
vi.mock("@/lib/useSession", () => ({
  useSession: () => sessionMock,
  matchStatusLabel: (status: string) => status,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/admin/registro",
}));
vi.mock("@/components/admin/AdminShell", () => ({
  AdminShell: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

import RegistroPage from "./page";

beforeEach(() => {
  apiMock.listMatches.mockResolvedValue(null);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("Súmula / registro do dia", () => {
  it("mostra o estado vazio quando a API devolve a lista de partidas nula", async () => {
    render(<RegistroPage />);

    expect(await screen.findByText("Nenhum dia de pelada com sorteio confirmado ainda.")).toBeTruthy();
    expect(screen.getByText("Nenhum dia com sorteio")).toBeTruthy();
    expect(screen.queryByText(/list\.filter is not a function/)).toBeNull();
    expect(screen.queryByText(/Application error/)).toBeNull();
  });
});
