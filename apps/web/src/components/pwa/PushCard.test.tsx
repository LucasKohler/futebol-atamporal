// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  subscription: null as { endpoint: string } | null,
  readFailed: false,
  permission: "default" as NotificationPermission,
  platform: { isIos: false, isAndroid: true, isIosSafari: false },
  standalone: true,
  getSubscription: vi.fn(),
  enablePush: vi.fn(),
}));

vi.mock("@/lib/useSession", () => ({
  useSession: () => ({ user: { id: "u1", displayName: "Lucas 7", memberships: [] }, group: { id: "g1" }, loading: false, isAdmin: false }),
}));
vi.mock("@/lib/push", () => ({
  getSubscription: h.getSubscription,
  isServerRevoked: async () => false,
  pushCapabilities: () => ({ hasNotification: true, hasServiceWorker: true, hasPushManager: true }),
  currentPermission: () => h.permission,
  currentPlatform: () => h.platform,
  isStandaloneDisplay: () => h.standalone,
  canCoordinatePush: () => true,
  enablePush: h.enablePush,
  disablePush: async () => ({ status: "none" }),
}));

import { PushCard } from "./PushCard";

beforeEach(() => {
  h.subscription = null;
  h.readFailed = false;
  h.permission = "default";
  h.platform = { isIos: false, isAndroid: true, isIosSafari: false };
  h.standalone = true;
  h.getSubscription.mockReset();
  h.getSubscription.mockImplementation(async () => {
    if (h.readFailed) throw new Error("service worker indisponível");
    return h.subscription;
  });
  h.enablePush.mockReset();
  h.enablePush.mockImplementation(async () => {
    h.subscription = { endpoint: "https://push.example/device" };
    h.permission = "granted";
    return { ok: true };
  });
});

afterEach(cleanup);

describe("PushCard", () => {
  it("sem flash ao abrir: skeleton na altura final até o estado resolver", async () => {
    let resolveSub!: (sub: { endpoint: string } | null) => void;
    h.getSubscription.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveSub = resolve;
      }),
    );

    render(<PushCard serverMode="Enabled" />);
    const card = screen.getByRole("region", { name: "Avisos no celular" });

    expect(card.dataset.state).toBe("loading");
    expect(card.getAttribute("aria-busy")).toBe("true");
    expect(within(card).getByRole("status", { name: "Carregando os avisos no celular" })).toBeTruthy();
    expect(within(card).getByRole("heading", { name: "Avisos no celular" })).toBeTruthy();
    expect(within(card).queryByText("Desativado")).toBeNull();
    expect(card.querySelector("[data-push-title]")?.className).toContain("h-6");
    expect(card.querySelector("[data-push-badge]")?.className).toContain("h-6");
    // Densidade: corpo (até 2 linhas de 20 px) + 8 px + ação de 44 px fecham 92 px; o skeleton usa
    // o mesmo orçamento do estado final para o bloco seguinte não se mover ao resolver.
    const content = card.querySelector("[data-push-content]");
    expect(content?.className).toContain("min-h-[92px]");
    expect(content?.className).toContain("grid-rows-[1fr_auto]");
    expect(card.querySelector("[data-push-body]")?.className ?? "").not.toContain("120px");
    expect(card.querySelector("[data-push-action]")?.className).toContain("h-11");

    await act(async () => resolveSub(null));
    await waitFor(() => expect(card.dataset.state).toBe("off"));

    // O mesmo card permanece: só o conteúdo interno muda, sem mover o que está abaixo.
    expect(screen.getByRole("region", { name: "Avisos no celular" })).toBe(card);
    expect(within(card).getByText("Desativado")).toBeTruthy();
    expect(within(card).getByRole("button", { name: "Ativar notificações" })).toBeTruthy();
    expect(card.querySelector("[data-push-content]")?.className).toContain("min-h-[92px]");
    expect(card.querySelector("[data-push-body]")?.className ?? "").not.toContain("120px");
    expect(card.querySelector("[data-push-action]")?.className).toContain("h-11");
  });

  it("Push desativado: selo Desativado e o botão primário Ativar notificações", async () => {
    render(<PushCard serverMode="Enabled" />);

    const card = await screen.findByRole("region", { name: "Avisos no celular" });
    await waitFor(() => expect(card.dataset.state).toBe("off"));
    expect(within(card).getByRole("heading", { name: "Avisos no celular" })).toBeTruthy();

    const badge = within(card).getByText("Desativado");
    expect(badge.dataset.tone).toBe("info");

    expect(within(card).getByText("Ative para receber o aviso quando a lista abrir ou o sorteio sair.")).toBeTruthy();

    const activate = within(card).getByRole("button", { name: "Ativar notificações" });
    expect(activate.dataset.variant).toBe("primary");
    expect(activate.className).toContain("bg-action");
    expect(within(card).queryByText("Ativado")).toBeNull();
  });

  it("ativar a permissão envia a inscrição e passa para Ativado", async () => {
    render(<PushCard serverMode="Enabled" />);

    fireEvent.click(await screen.findByRole("button", { name: "Ativar notificações" }));

    expect(await screen.findByText("Ativado")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Desativar neste aparelho" })).toBeTruthy();
    expect(h.enablePush).toHaveBeenCalledTimes(1);
    expect(h.enablePush).toHaveBeenCalledWith("u1");
  });

  it("já inscrito mostra Ativado", async () => {
    h.permission = "granted";
    h.subscription = { endpoint: "https://push.example/device" };
    render(<PushCard serverMode="Enabled" />);

    const card = await screen.findByRole("region", { name: "Avisos no celular" });
    expect(await within(card).findByText("Ativado")).toBeTruthy();
    expect(card.dataset.state).toBe("on");
    expect(within(card).getByText("Ativado").dataset.tone).toBe("success");
    const disable = within(card).getByRole("button", { name: "Desativar neste aparelho" });
    expect(disable).toBeTruthy();
    // Desligar avisos não é confirmação: o botão não leva ícone de check.
    expect(disable.querySelector("svg")).toBeNull();
  });

  it("permissão negada continua Desativado e ensina a liberar nas configurações", async () => {
    h.permission = "denied";
    render(<PushCard serverMode="Enabled" />);

    const card = await screen.findByRole("region", { name: "Avisos no celular" });
    expect(await within(card).findByText("Desativado")).toBeTruthy();
    expect(card.dataset.state).toBe("off");
    expect(within(card).getByText(/configurações/)).toBeTruthy();
    expect(within(card).getByRole("button", { name: "Verificar de novo" })).toBeTruthy();
    expect(within(card).queryByRole("button", { name: "Ativar notificações" })).toBeNull();
    // Ajuda curta dividida com a ação no mesmo orçamento compacto: nada cresce ao resolver.
    expect(card.querySelector("[data-push-content]")?.className).toContain("min-h-[92px]");
    expect(card.querySelector("[data-push-action]")?.className).toContain("h-11");
  });

  it("iOS sem instalação ensina a instalar na Tela de Início com Verificar de novo", async () => {
    h.platform = { isIos: true, isAndroid: false, isIosSafari: true };
    h.standalone = false;
    render(<PushCard serverMode="Enabled" />);

    const card = await screen.findByRole("region", { name: "Avisos no celular" });
    expect(await within(card).findByText("Desativado")).toBeTruthy();
    expect(within(card).getByText(/Tela de Início/)).toBeTruthy();
    expect(within(card).getByRole("button", { name: "Verificar de novo" })).toBeTruthy();
    expect(card.querySelector("[data-push-content]")?.className).toContain("min-h-[92px]");
  });

  it("servidor sem push: selo Indisponível, texto Desligado no servidor e nenhum botão", async () => {
    render(<PushCard serverMode="Disabled" />);

    const card = await screen.findByRole("region", { name: "Avisos no celular" });
    expect(await within(card).findByText("Indisponível")).toBeTruthy();
    expect(card.dataset.state).toBe("unavailable");
    expect(within(card).getByText("Indisponível").dataset.tone).toBe("warning");
    expect(within(card).getByText("Desligado no servidor")).toBeTruthy();
    expect(within(card).queryAllByRole("button")).toHaveLength(0);
    // Sem ação, o corpo usa a sobra e o rodapé de ação não reserva 44 px vazios.
    expect(card.querySelector("[data-push-action]")?.className ?? "").not.toContain("min-h-11");
    expect(card.querySelector("[data-push-content]")?.className).toContain("min-h-[92px]");
  });

  it("título inteiro em 375 px: sem truncate e com o selo numa linha abaixo", async () => {
    render(<PushCard serverMode="Enabled" />);

    const card = await screen.findByRole("region", { name: "Avisos no celular" });
    await waitFor(() => expect(card.dataset.state).toBe("off"));
    const heading = within(card).getByRole("heading", { name: "Avisos no celular" });
    expect(heading.className).not.toContain("truncate");

    const badgeRow = card.querySelector("[data-push-badge]");
    expect(badgeRow).toBeTruthy();
    expect(badgeRow!.contains(heading)).toBe(false);
    expect(within(badgeRow as HTMLElement).getByText("Desativado")).toBeTruthy();
  });

  it("falha ao ler a inscrição não afirma Desativado e mantém as duas ações no orçamento", async () => {
    h.readFailed = true;
    render(<PushCard serverMode="Enabled" />);

    expect(await screen.findByText("Não verificado")).toBeTruthy();
    expect(screen.queryByText("Desativado")).toBeNull();
    expect(screen.getByText(/Não foi possível verificar este aparelho/)).toBeTruthy();
    const verify = screen.getByRole("button", { name: "Verificar de novo" });
    const disable = screen.getByRole("button", { name: "Desativar" });
    // Par em uma linha (44 px): a falha de leitura não empilha dois botões nem cresce o card.
    expect(disable.parentElement).toBe(verify.parentElement);
    expect(verify.parentElement?.className).toContain("grid-cols-2");
    expect(disable.querySelector("svg")).toBeNull();
    const card = screen.getByRole("region", { name: "Avisos no celular" });
    expect(card.dataset.verification).toBe("unverified");
    expect(card.querySelector("[data-push-content]")?.className).toContain("min-h-[92px]");
    expect(card.querySelector("[data-push-action]")?.className).toContain("h-11");
  });
});
