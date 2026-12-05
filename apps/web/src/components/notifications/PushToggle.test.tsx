// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/useSession", () => ({
  useSession: () => ({ user: { id: "u1", displayName: "Lucas 7", memberships: [] }, group: { id: "g1" }, loading: false, isAdmin: false }),
}));
vi.mock("@/lib/push", () => ({
  getSubscription: async () => null,
  isServerRevoked: async () => false,
  pushCapabilities: () => ({ hasNotification: true, hasServiceWorker: true, hasPushManager: true }),
  currentPermission: () => "default",
  currentPlatform: () => ({ isIos: false, isAndroid: true, isIosSafari: false }),
  isStandaloneDisplay: () => true,
  canCoordinatePush: () => true,
  enablePush: async () => ({ ok: true }),
  disablePush: async () => ({ status: "none" }),
}));

import { PushToggle } from "./PushToggle";

afterEach(cleanup);

describe("PushToggle", () => {
  it("Push desativado: card com o selo Desativado e o botão primário Ativar notificações", async () => {
    render(<PushToggle serverMode="Enabled" />);

    const card = await screen.findByRole("region", { name: "Avisos no celular" });
    expect(within(card).getByRole("heading", { name: "Avisos no celular" })).toBeTruthy();

    const badge = within(card).getByText("Desativado");
    expect(badge.dataset.tone).toBe("info");

    expect(within(card).getByText("Ative as notificações para receber o aviso assim que a lista abrir ou os times forem sorteados.")).toBeTruthy();

    const activate = within(card).getByRole("button", { name: "Ativar notificações" });
    expect(activate.dataset.variant).toBe("primary");
    expect(activate.className).toContain("bg-action");
    expect(within(card).queryByText("Ativado")).toBeNull();
  });
});
