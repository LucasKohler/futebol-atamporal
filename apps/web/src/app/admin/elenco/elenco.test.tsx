// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GroupPlayer, MonthlyMember } from "@/lib/api";

const apiMock = vi.hoisted(() => ({
  listPlayers: vi.fn(),
  listMembers: vi.fn(),
  setNickname: vi.fn(),
  setRatings: vi.fn(),
  setMemberStatus: vi.fn(),
  addMember: vi.fn(),
  resetPlayerPassword: vi.fn(),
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

vi.mock("@/lib/api", () => ({ api: apiMock }));
vi.mock("@/lib/useSession", () => ({ useSession: () => sessionMock }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/admin/elenco",
}));
vi.mock("@/components/admin/AdminShell", () => ({
  AdminShell: ({ title, description, children }: { title?: string; description?: ReactNode; children?: ReactNode }) => (
    <div>
      {title ? <h1>{title.toUpperCase()}</h1> : null}
      {description ? <p>{description}</p> : null}
      {children}
    </div>
  ),
}));

import ElencoPage from "./page";

const players: GroupPlayer[] = [
  {
    playerProfileId: "ana",
    registeredName: "Ana Souza",
    nickname: null,
    displayName: "Ana Souza",
    phone: "(11) 98888-0001",
    isMonthlyMember: true,
    lineRating: 7.5,
    canPlayGoalkeeper: true,
    goalkeeperRating: 6.5,
  },
  {
    playerProfileId: "bruno",
    registeredName: "Bruno Lima",
    nickname: null,
    displayName: "Bruno Lima",
    phone: "11988880002",
    isMonthlyMember: false,
    lineRating: 5,
    canPlayGoalkeeper: false,
    goalkeeperRating: null,
  },
  {
    playerProfileId: "carla",
    registeredName: "Carla Dias",
    nickname: null,
    displayName: "Carla Dias",
    phone: "(11) 98888-0003",
    isMonthlyMember: true,
    lineRating: 6,
    canPlayGoalkeeper: true,
    goalkeeperRating: 8,
  },
  {
    // Apto ao gol, mas sem nota: não entra em "Goleiros aptos" (a tela lista quem tem nota de goleiro).
    playerProfileId: "diego",
    registeredName: "Diego Alves",
    nickname: null,
    displayName: "Diego Alves",
    phone: "(11) 98888-0004",
    isMonthlyMember: false,
    lineRating: 4,
    canPlayGoalkeeper: true,
    goalkeeperRating: null,
  },
];

beforeEach(() => {
  apiMock.listPlayers.mockResolvedValue(players);
  apiMock.listMembers.mockResolvedValue([] as MonthlyMember[]);
  apiMock.setNickname.mockImplementation(async (_groupId: string, _id: string, nickname: string | null) => ({
    ...players[0],
    nickname,
    displayName: nickname ?? players[0].registeredName,
  }));
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("Elenco & Notas", () => {
  it("mostra o título, a descrição, a busca com ícone e os chips com contagem", async () => {
    render(<ElencoPage />);
    await screen.findByText("Ana Souza");

    expect(screen.getByRole("heading", { level: 1, name: "ELENCO & NOTAS" })).toBeTruthy();
    expect(screen.getByText("Busque um jogador para editar apelido, notas de linha e goleiro e vínculo.")).toBeTruthy();
    expect(screen.getByText("(11) 98888-0002")).toBeTruthy();

    const search = screen.getByRole("searchbox", { name: "Buscar jogador" });
    expect(search.getAttribute("placeholder")).toBe("Nome, apelido ou celular");
    expect(document.querySelector('svg[data-icon="search"]')).toBeTruthy();

    const todos = screen.getByRole("button", { name: /Todos/ });
    expect(todos.textContent).toContain("(4)");
    expect(todos.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: /Goleiros aptos/ }).textContent).toContain("(2)");
    expect(screen.getByRole("button", { name: /Mensalistas/ }).textContent).toContain("(2)");
  });

  it("filtro Goleiros aptos mostra só quem tem nota de goleiro", async () => {
    render(<ElencoPage />);
    await screen.findByText("Bruno Lima");

    fireEvent.click(screen.getByRole("button", { name: /Goleiros aptos/ }));

    expect(screen.getByRole("listitem", { name: "Ana Souza" })).toBeTruthy();
    expect(screen.getByRole("listitem", { name: "Carla Dias" })).toBeTruthy();
    expect(screen.queryByRole("listitem", { name: "Bruno Lima" })).toBeNull();
    expect(screen.queryByRole("listitem", { name: "Diego Alves" })).toBeNull();
    expect(screen.getByRole("button", { name: /Goleiros aptos/ }).getAttribute("aria-pressed")).toBe("true");
  });

  it("mostra notas, vínculo e o botão Editar, que abre o editor e salva o apelido", async () => {
    render(<ElencoPage />);
    const anaRow = await screen.findByRole("listitem", { name: "Ana Souza" });

    expect(within(anaRow).getByText("Linha 7,5")).toBeTruthy();
    expect(within(anaRow).getByText("Gol 6,5")).toBeTruthy();
    expect(within(anaRow).getByText("Mensalista")).toBeTruthy();

    const brunoRow = screen.getByRole("listitem", { name: "Bruno Lima" });
    expect(within(brunoRow).getByText("Sem gol")).toBeTruthy();
    expect(within(brunoRow).getByText("Avulso")).toBeTruthy();

    fireEvent.click(within(anaRow).getByRole("button", { name: "Editar" }));
    const form = screen.getByRole("form", { name: "Editar Ana Souza" });
    expect(within(form).getByLabelText("Apelido fixo (opcional)")).toBeTruthy();
    expect(within(form).getByLabelText("Linha")).toBeTruthy();
    expect(within(form).getByLabelText("Goleiro")).toBeTruthy();
    expect(within(form).getByLabelText("Apto para o gol")).toBeTruthy();
    expect(within(form).getByRole("button", { name: "Salvar alterações" })).toBeTruthy();
    const editorPanel = document.getElementById("editor-ana");
    expect(editorPanel).toBeTruthy();
    expect(within(editorPanel!).getByText("Vínculo de mensalista")).toBeTruthy();

    fireEvent.change(within(form).getByLabelText("Apelido fixo (opcional)"), { target: { value: "Cap" } });
    fireEvent.click(within(form).getByRole("button", { name: "Salvar alterações" }));

    await waitFor(() => expect(apiMock.setNickname).toHaveBeenCalledWith("group-1", "ana", "Cap"));
    expect(await screen.findByRole("listitem", { name: "Cap" })).toBeTruthy();
  });

  it("busca sem resultado mostra o termo buscado no estado vazio e permite limpar", async () => {
    render(<ElencoPage />);
    await screen.findByText("Ana Souza");

    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar jogador" }), { target: { value: "Zé Ninguém" } });

    expect(screen.getByText("Nenhum jogador encontrado para “Zé Ninguém”")).toBeTruthy();
    expect(screen.getByText(/Não encontramos ninguém com “Zé Ninguém”/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Limpar busca e filtros" }));
    expect(screen.getByRole("listitem", { name: "Ana Souza" })).toBeTruthy();
  });

  it("mostra o celular do elenco com máscara, nunca os dígitos crus", async () => {
    apiMock.listPlayers.mockResolvedValue([
      {
        ...players[0],
        playerProfileId: "lucas",
        registeredName: "Lucas 7",
        displayName: "Lucas 7",
        phone: "11999991012",
      },
    ]);

    render(<ElencoPage />);

    const row = await screen.findByRole("listitem", { name: "Lucas 7" });
    expect(within(row).getByText("(11) 99999-1012")).toBeTruthy();
    expect(within(row).queryByText("11999991012")).toBeNull();
  });
});
