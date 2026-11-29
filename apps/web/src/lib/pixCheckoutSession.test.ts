import { describe, expect, it } from "vitest";
import { createCheckoutSessions } from "./pixCheckoutSession";

describe("createCheckoutSessions", () => {
  it("gera tokens monotônicos e acompanha a chave ativa", () => {
    const sessions = createCheckoutSessions();
    expect(sessions.activeKey()).toBeNull();

    const t1 = sessions.start("d:match-1");
    expect(sessions.isCurrent(t1)).toBe(true);
    expect(sessions.activeKey()).toBe("d:match-1");

    const t2 = sessions.start("m:pay-2");
    expect(t2).toBeGreaterThan(t1);
    expect(sessions.isCurrent(t1)).toBe(false);
    expect(sessions.isCurrent(t2)).toBe(true);
    expect(sessions.activeKey()).toBe("m:pay-2");
  });

  it("invalida a sessão ao fechar para impedir reabertura por resposta assíncrona tardia", async () => {
    const sessions = createCheckoutSessions();
    let resolveCharge!: (id: string) => void;
    const pendingCharge = new Promise<string>((resolve) => {
      resolveCharge = resolve;
    });

    let reopened = false;
    const token = sessions.start("d:match-1");
    const task = pendingCharge.then(() => {
      if (sessions.isCurrent(token)) reopened = true;
    });

    // Usuário fecha a folha antes da API responder.
    sessions.close();
    expect(sessions.activeKey()).toBeNull();
    expect(sessions.isCurrent(token)).toBe(false);

    resolveCharge("pix-late");
    await task;
    expect(reopened).toBe(false);
  });

  it("ignora erro tardio de geração/regeneração após fechamento ou troca de cobrança", async () => {
    const sessions = createCheckoutSessions();
    let rejectFirst!: (err: Error) => void;
    const firstRequest = new Promise<never>((_, reject) => {
      rejectFirst = reject;
    });

    const errors: string[] = [];
    const t1 = sessions.start("d:match-1");
    const firstTask = firstRequest.catch((err: Error) => {
      if (sessions.isCurrent(t1)) errors.push(err.message);
    });

    // Usuário abre outra cobrança antes da primeira falhar.
    const t2 = sessions.start("d:match-2");
    rejectFirst(new Error("timeout tardio"));
    await firstTask;

    expect(errors).toEqual([]);
    expect(sessions.isCurrent(t2)).toBe(true);
    expect(sessions.activeKey()).toBe("d:match-2");
  });

  it("não permite que regeneração tardia reabra folha fechada", async () => {
    const sessions = createCheckoutSessions();
    const token = sessions.start("d:match-1");

    let resolveRegen!: () => void;
    const regenPromise = new Promise<void>((resolve) => {
      resolveRegen = resolve;
    });

    let applied = false;
    const regen = regenPromise.then(() => {
      if (sessions.isCurrent(token)) applied = true;
    });

    sessions.close();
    resolveRegen();
    await regen;

    expect(applied).toBe(false);
  });
});
