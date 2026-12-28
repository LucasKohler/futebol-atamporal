// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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
  addPlayer: vi.fn(),
  setPlayerPhone: vi.fn(),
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
    phone: "11 98888-0001",
    isMonthlyMember: true,
    lineRating: 7.5,
    canPlayGoalkeeper: true,
    goalkeeperRating: 6.5,
    primaryRole: "Goalkeeper",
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
    primaryRole: "Line",
  },
  {
    playerProfileId: "carla",
    registeredName: "Carla Dias",
    nickname: null,
    displayName: "Carla Dias",
    phone: "11 98888-0003",
    isMonthlyMember: true,
    lineRating: 6,
    canPlayGoalkeeper: true,
    goalkeeperRating: 8,
    primaryRole: "Line",
  },
  {
    // Apto ao gol, sem nota: entra em "Goleiros aptos" porque o filtro usa a aptidão.
    playerProfileId: "diego",
    registeredName: "Diego Alves",
    nickname: null,
    displayName: "Diego Alves",
    phone: "11 98888-0004",
    isMonthlyMember: false,
    lineRating: 4,
    canPlayGoalkeeper: true,
    goalkeeperRating: null,
    primaryRole: "Line",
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
  apiMock.setRatings.mockImplementation(
    async (
      _groupId: string,
      id: string,
      body: { lineRating: number; canPlayGoalkeeper: boolean; goalkeeperRating: number | null; primaryRole?: GroupPlayer["primaryRole"] },
    ) => {
      const current = players.find((p) => p.playerProfileId === id)!;
      return {
        ...current,
        lineRating: body.lineRating,
        canPlayGoalkeeper: body.canPlayGoalkeeper,
        goalkeeperRating: body.goalkeeperRating,
        primaryRole: body.primaryRole ?? current.primaryRole,
      };
    },
  );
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
    expect(screen.getByText("11 98888-0002")).toBeTruthy();

    const search = screen.getByRole("searchbox", { name: "Buscar jogador" });
    expect(search.getAttribute("placeholder")).toBe("Nome, apelido ou celular");
    expect(document.querySelector('svg[data-icon="search"]')).toBeTruthy();

    const todos = screen.getByRole("button", { name: /Todos/ });
    expect(todos.textContent).toContain("(4)");
    expect(todos.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: /Goleiros aptos/ }).textContent).toContain("(3)");
    expect(screen.getByRole("button", { name: /Mensalistas/ }).textContent).toContain("(2)");
  });

  it("filtro Goleiros aptos mostra aptos ao gol, com ou sem nota, e exclui quem não é apto", async () => {
    render(<ElencoPage />);
    await screen.findByText("Bruno Lima");

    fireEvent.click(screen.getByRole("button", { name: /Goleiros aptos/ }));

    expect(screen.getByRole("listitem", { name: "Ana Souza" })).toBeTruthy();
    expect(screen.getByRole("listitem", { name: "Carla Dias" })).toBeTruthy();
    expect(screen.getByRole("listitem", { name: "Diego Alves" })).toBeTruthy();
    expect(screen.queryByRole("listitem", { name: "Bruno Lima" })).toBeNull();
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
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
    expect(within(row).getByText("11 99999-1012")).toBeTruthy();
    expect(within(row).queryByText("11999991012")).toBeNull();
  });

  it("cards fechados diferenciam Goleiro principal de Apto p/ gol", async () => {
    render(<ElencoPage />);
    const anaRow = await screen.findByRole("listitem", { name: "Ana Souza" });
    const brunoRow = screen.getByRole("listitem", { name: "Bruno Lima" });
    const carlaRow = screen.getByRole("listitem", { name: "Carla Dias" });
    const diegoRow = screen.getByRole("listitem", { name: "Diego Alves" });

    const anaBadge = within(anaRow).getByText("Goleiro");
    expect(anaBadge.className).toContain("text-fg-brand");
    expect(within(anaRow).queryByText("Apto p/ gol")).toBeNull();

    const carlaBadge = within(carlaRow).getByText("Apto p/ gol");
    expect(carlaBadge.className).toContain("text-success");
    expect(within(carlaRow).queryByText("Goleiro")).toBeNull();

    expect(within(diegoRow).getByText("Apto p/ gol")).toBeTruthy();
    expect(within(brunoRow).queryByText("Goleiro")).toBeNull();
    expect(within(brunoRow).queryByText("Apto p/ gol")).toBeNull();
  });

  it("Função principal fica dentro de Notas; escolher Goleiro marca Apto para o gol e salva a função", async () => {
    render(<ElencoPage />);
    const brunoRow = await screen.findByRole("listitem", { name: "Bruno Lima" });
    fireEvent.click(within(brunoRow).getByRole("button", { name: "Editar" }));

    const form = screen.getByRole("form", { name: "Editar Bruno Lima" });
    const notes = within(form).getByRole("group", { name: /Notas \(0 a 10\)/i });
    const roleGroup = within(notes).getByRole("radiogroup", { name: "Função principal" });
    const lineOption = within(roleGroup).getByRole("radio", { name: "Linha" });
    const gkOption = within(roleGroup).getByRole("radio", { name: "Goleiro" });
    expect(lineOption.getAttribute("aria-checked")).toBe("true");
    expect(gkOption.getAttribute("aria-checked")).toBe("false");
    expect(within(form).getByText(/permite escolher jogar na linha/i)).toBeTruthy();

    const canGk = within(form).getByLabelText("Apto para o gol") as HTMLInputElement;
    expect(canGk.checked).toBe(false);
    fireEvent.click(gkOption);
    expect(gkOption.getAttribute("aria-checked")).toBe("true");
    expect(canGk.checked).toBe(true);

    fireEvent.click(within(form).getByRole("button", { name: "Salvar alterações" }));

    await waitFor(() =>
      expect(apiMock.setRatings).toHaveBeenCalledWith(
        "group-1",
        "bruno",
        expect.objectContaining({ canPlayGoalkeeper: true, primaryRole: "Goalkeeper" }),
      ),
    );
    fireEvent.click(within(brunoRow).getAllByRole("button", { name: "Fechar" })[0]);
    expect(within(brunoRow).queryByRole("form")).toBeNull();
    const gkBadge = within(brunoRow).getByText("Goleiro");
    expect(gkBadge.className).toContain("text-fg-brand");
  });

  it("desmarcar Apto para o gol redefine a Função principal para Linha", async () => {
    render(<ElencoPage />);
    const anaRow = await screen.findByRole("listitem", { name: "Ana Souza" });
    fireEvent.click(within(anaRow).getByRole("button", { name: "Editar" }));

    const form = screen.getByRole("form", { name: "Editar Ana Souza" });
    const roleGroup = within(form).getByRole("radiogroup", { name: "Função principal" });
    const lineOption = within(roleGroup).getByRole("radio", { name: "Linha" });
    const gkOption = within(roleGroup).getByRole("radio", { name: "Goleiro" });
    expect(gkOption.getAttribute("aria-checked")).toBe("true");

    fireEvent.click(within(form).getByLabelText("Apto para o gol"));
    expect(lineOption.getAttribute("aria-checked")).toBe("true");
    expect(gkOption.getAttribute("aria-checked")).toBe("false");

    fireEvent.click(within(form).getByRole("button", { name: "Salvar alterações" }));

    await waitFor(() =>
      expect(apiMock.setRatings).toHaveBeenCalledWith(
        "group-1",
        "ana",
        expect.objectContaining({ canPlayGoalkeeper: false, goalkeeperRating: null, primaryRole: "Line" }),
      ),
    );
    fireEvent.click(within(anaRow).getAllByRole("button", { name: "Fechar" })[0]);
    expect(within(anaRow).queryByText("Goleiro")).toBeNull();
    expect(within(anaRow).queryByText("Apto p/ gol")).toBeNull();
  });

  it("Goleiro principal pode passar a jogar na linha mantendo Apto para o gol", async () => {
    render(<ElencoPage />);
    const anaRow = await screen.findByRole("listitem", { name: "Ana Souza" });
    fireEvent.click(within(anaRow).getByRole("button", { name: "Editar" }));

    const form = screen.getByRole("form", { name: "Editar Ana Souza" });
    const roleGroup = within(form).getByRole("radiogroup", { name: "Função principal" });
    fireEvent.click(within(roleGroup).getByRole("radio", { name: "Linha" }));
    expect(within(roleGroup).getByRole("radio", { name: "Linha" }).getAttribute("aria-checked")).toBe("true");
    expect((within(form).getByLabelText("Apto para o gol") as HTMLInputElement).checked).toBe(true);
    expect((within(form).getByLabelText("Goleiro") as HTMLInputElement).disabled).toBe(false);

    fireEvent.click(within(form).getByRole("button", { name: "Salvar alterações" }));

    await waitFor(() =>
      expect(apiMock.setRatings).toHaveBeenCalledWith(
        "group-1",
        "ana",
        expect.objectContaining({ canPlayGoalkeeper: true, goalkeeperRating: 6.5, primaryRole: "Line" }),
      ),
    );
    fireEvent.click(within(anaRow).getAllByRole("button", { name: "Fechar" })[0]);
    const aptBadge = within(anaRow).getByText("Apto p/ gol");
    expect(aptBadge.className).toContain("text-success");
    expect(within(anaRow).queryByText("Goleiro")).toBeNull();
  });

  it("editar apenas a nota de linha não reenvia a Função principal inalterada", async () => {
    render(<ElencoPage />);
    const anaRow = await screen.findByRole("listitem", { name: "Ana Souza" });
    fireEvent.click(within(anaRow).getByRole("button", { name: "Editar" }));

    const form = screen.getByRole("form", { name: "Editar Ana Souza" });
    fireEvent.change(within(form).getByLabelText("Linha"), { target: { value: "8" } });
    fireEvent.click(within(form).getByRole("button", { name: "Salvar alterações" }));

    await waitFor(() => expect(apiMock.setRatings).toHaveBeenCalledTimes(1));
    const body = apiMock.setRatings.mock.calls[0][2];
    expect(body).toMatchObject({ lineRating: 8, canPlayGoalkeeper: true, goalkeeperRating: 6.5 });
    expect(body).not.toHaveProperty("primaryRole");
  });

  it("desmarcar Apto para o gol de um jogador já Linha envia primaryRole Line", async () => {
    render(<ElencoPage />);
    const carlaRow = await screen.findByRole("listitem", { name: "Carla Dias" });
    fireEvent.click(within(carlaRow).getByRole("button", { name: "Editar" }));

    const form = screen.getByRole("form", { name: "Editar Carla Dias" });
    fireEvent.click(within(form).getByLabelText("Apto para o gol"));
    fireEvent.click(within(form).getByRole("button", { name: "Salvar alterações" }));

    await waitFor(() => expect(apiMock.setRatings).toHaveBeenCalledTimes(1));
    expect(apiMock.setRatings.mock.calls[0][2]).toMatchObject({
      canPlayGoalkeeper: false,
      goalkeeperRating: null,
      primaryRole: "Line",
    });
  });

  it("resposta atrasada do save não sobrescreve a Função principal editada durante a requisição", async () => {
    let resolveRatings!: (value: GroupPlayer) => void;
    apiMock.setRatings.mockImplementationOnce(
      () =>
        new Promise<GroupPlayer>((resolve) => {
          resolveRatings = resolve;
        }),
    );

    render(<ElencoPage />);
    const brunoRow = await screen.findByRole("listitem", { name: "Bruno Lima" });
    fireEvent.click(within(brunoRow).getByRole("button", { name: "Editar" }));

    const form = screen.getByRole("form", { name: "Editar Bruno Lima" });
    const roleGroup = within(form).getByRole("radiogroup", { name: "Função principal" });
    fireEvent.click(within(roleGroup).getByRole("radio", { name: "Goleiro" }));
    fireEvent.click(within(form).getByRole("button", { name: "Salvar alterações" }));
    await waitFor(() => expect(apiMock.setRatings).toHaveBeenCalledTimes(1));

    fireEvent.click(within(roleGroup).getByRole("radio", { name: "Linha" }));
    expect(within(roleGroup).getByRole("radio", { name: "Linha" }).getAttribute("aria-checked")).toBe("true");

    await act(async () => {
      resolveRatings({ ...players[1], canPlayGoalkeeper: true, primaryRole: "Goalkeeper", goalkeeperRating: null });
    });
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Salvo"));

    expect(within(roleGroup).getByRole("radio", { name: "Linha" }).getAttribute("aria-checked")).toBe("true");
    expect(within(roleGroup).getByRole("radio", { name: "Goleiro" }).getAttribute("aria-checked")).toBe("false");
  });
});

describe("Primeiro acesso no Elenco", () => {
  const pending: GroupPlayer = {
    ...players[1],
    playerProfileId: "novo",
    registeredName: "Novo Jogador",
    displayName: "Novo Jogador",
    phone: "11977776666",
    awaitingFirstAccess: true,
  };

  async function openEditor(name: string) {
    const row = await screen.findByRole("listitem", { name });
    fireEvent.click(within(row).getByRole("button", { name: "Editar" }));
    return row;
  }

  it("quem nunca entrou tem o envio pronto para o WhatsApp, com o celular só no fragmento do link", async () => {
    apiMock.listPlayers.mockResolvedValue([players[0], pending]);
    render(<ElencoPage />);
    const row = await openEditor("Novo Jogador");

    expect(within(row).getByText("Nunca entrou")).toBeTruthy();
    const send = new URL((within(row).getByRole("link", { name: "Enviar no WhatsApp" }) as HTMLAnchorElement).href);
    expect(send.origin + send.pathname).toBe("https://wa.me/5511977776666");
    expect(send.hash).toBe("");
    const text = send.searchParams.get("text")!;
    expect(text).toContain("Novo Jogador");
    const link = new URL(text.slice(text.indexOf("http")));
    expect(link.pathname + link.search).toBe("/login");
    expect(link.hash).toBe("#cel=11977776666");
    // Sem senha ainda, não há o que redefinir.
    expect(within(row).queryByRole("button", { name: "Redefinir senha" })).toBeNull();
  });

  it("quem já entrou não mostra envio nem troca de celular", async () => {
    render(<ElencoPage />);
    const row = await openEditor("Ana Souza");
    expect(within(row).queryByText("Nunca entrou")).toBeNull();
    expect(within(row).queryByRole("link", { name: "Enviar no WhatsApp" })).toBeNull();
    expect(within(row).queryByLabelText("Celular")).toBeNull();
    expect(within(row).getByRole("button", { name: "Redefinir senha" })).toBeTruthy();
  });

  it("celular provisório bloqueia o envio até o admin salvar o número verdadeiro", async () => {
    apiMock.listPlayers.mockResolvedValue([{ ...pending, phone: "00099900001" }]);
    apiMock.setPlayerPhone.mockResolvedValue(pending);
    render(<ElencoPage />);
    const row = await openEditor("Novo Jogador");

    expect(within(row).getByText("Sem celular")).toBeTruthy();
    expect(within(row).queryByRole("link", { name: "Enviar no WhatsApp" })).toBeNull();
    expect(within(row).getByText("Salve o celular verdadeiro para enviar o acesso.")).toBeTruthy();

    fireEvent.change(within(row).getByLabelText("Celular"), { target: { value: "11977776666" } });
    fireEvent.click(within(row).getByRole("button", { name: "Salvar" }));
    expect(await within(row).findByRole("link", { name: "Enviar no WhatsApp" })).toBeTruthy();
    expect(apiMock.setPlayerPhone).toHaveBeenCalledWith("group-1", "novo", "11977776666");
  });

  it("copia o link e, sem permissão, mostra o texto para copiar à mão", async () => {
    const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("negado"));
    Object.defineProperty(window.navigator, "clipboard", { configurable: true, value: { writeText } });
    apiMock.listPlayers.mockResolvedValue([pending]);
    render(<ElencoPage />);
    const row = await openEditor("Novo Jogador");
    const link = `${window.location.origin}/login#cel=11977776666`;

    fireEvent.click(within(row).getByRole("button", { name: "Copiar link" }));
    expect(await within(row).findByText("Link copiado.")).toBeTruthy();
    expect(writeText).toHaveBeenCalledWith(link);

    fireEvent.click(within(row).getByRole("button", { name: "Copiar link" }));
    expect(((await within(row).findByLabelText("Link de acesso")) as HTMLInputElement).value).toBe(link);
  });

  it("adiciona jogador, valida os campos e já abre o envio do acesso", async () => {
    apiMock.addPlayer.mockRejectedValueOnce(new Error("Já existe uma conta com este celular.")).mockResolvedValueOnce(pending);
    render(<ElencoPage />);
    await screen.findByText("Ana Souza");
    fireEvent.click(screen.getByRole("button", { name: "Adicionar jogador" }));
    const form = screen.getByRole("form", { name: "Adicionar jogador" });
    const submit = () => fireEvent.submit(form);

    submit();
    expect(within(form).getByRole("alert").textContent).toBe("Informe o nome.");
    fireEvent.change(within(form).getByLabelText("Nome"), { target: { value: " Novo Jogador " } });
    submit();
    expect(within(form).getByRole("alert").textContent).toBe("Informe o celular.");
    expect(apiMock.addPlayer).not.toHaveBeenCalled();

    fireEvent.change(within(form).getByLabelText("Celular"), { target: { value: "11977776666" } });
    submit();
    expect(await within(form).findByText("Já existe uma conta com este celular.")).toBeTruthy();
    submit();
    const row = await screen.findByRole("listitem", { name: "Novo Jogador" });
    expect(apiMock.addPlayer).toHaveBeenLastCalledWith("group-1", "Novo Jogador", "11977776666");
    expect(within(row).getByRole("link", { name: "Enviar no WhatsApp" })).toBeTruthy();
    expect(screen.queryByRole("form", { name: "Adicionar jogador" })).toBeNull();
  });
});
