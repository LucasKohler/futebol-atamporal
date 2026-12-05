// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import AdminSetupPage from "./page";

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  applyUser: vi.fn(),
  adminSetup: vi.fn(),
  adminRecovery: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mocks.replace }),
}));

vi.mock("@/lib/useSession", () => ({
  useSession: () => ({ applyUser: mocks.applyUser }),
}));

vi.mock("@/lib/api", () => {
  class ApiError extends Error {
    status: number;
    code: string | null;

    constructor(message: string, status: number, code: string | null) {
      super(message);
      this.name = "ApiError";
      this.status = status;
      this.code = code;
    }
  }

  return {
    ApiError,
    api: {
      adminSetup: mocks.adminSetup,
      adminRecovery: mocks.adminRecovery,
    },
  };
});

beforeEach(() => {
  mocks.replace.mockReset();
  mocks.applyUser.mockReset().mockResolvedValue(undefined);
  mocks.adminSetup.mockReset();
  mocks.adminRecovery.mockReset();
  window.history.replaceState({}, "", "/configuracao-inicial");
});

afterEach(cleanup);

describe("configuração inicial do admin", () => {
  it("abre em Primeiro acesso com abas acessíveis e os campos da configuração", () => {
    render(<AdminSetupPage />);

    expect(screen.getByRole("tablist", { name: "O que você precisa fazer" })).toBeTruthy();
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((tab) => tab.textContent)).toEqual(["Primeiro acesso", "Esqueci a senha"]);
    expect(tabs[0].getAttribute("aria-selected")).toBe("true");
    expect(tabs[1].getAttribute("aria-selected")).toBe("false");

    expect(screen.getByLabelText("Código de configuração")).toBeTruthy();
    expect(screen.getByLabelText("Celular do admin")).toBeTruthy();
    expect(screen.getByLabelText("Senha do admin")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Criar acesso do admin" })).toBeTruthy();
    expect(screen.getByText(/de uso único e fornecido por quem opera o servidor/)).toBeTruthy();
  });

  it("abre direto em Esqueci a senha com ?aba=recuperar", async () => {
    window.history.replaceState({}, "", "/configuracao-inicial?aba=recuperar");
    render(<AdminSetupPage />);

    await waitFor(() => {
      expect(screen.getByRole("tab", { name: "Esqueci a senha" }).getAttribute("aria-selected")).toBe("true");
    });
    expect(screen.getByRole("tab", { name: "Primeiro acesso" }).getAttribute("aria-selected")).toBe("false");
    expect(screen.getByLabelText("Código de recuperação")).toBeTruthy();
    expect(screen.getByLabelText("Nova senha do admin")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Trocar senha do admin" })).toBeTruthy();
    expect(screen.getByText(/Para o admin que esqueceu a senha/)).toBeTruthy();
    expect(screen.getByText(/Jogadores pedem a redefinição direto ao admin/)).toBeTruthy();
    expect(screen.queryByLabelText("Código de configuração")).toBeNull();
  });

  it("trocar de aba preserva o celular digitado", () => {
    render(<AdminSetupPage />);

    fireEvent.change(screen.getByLabelText("Celular do admin"), { target: { value: "11 98888-7777" } });
    fireEvent.click(screen.getByRole("tab", { name: "Esqueci a senha" }));

    expect((screen.getByLabelText("Celular do admin") as HTMLInputElement).value).toBe("11 98888-7777");
    expect(screen.getByRole("tab", { name: "Esqueci a senha" }).getAttribute("aria-selected")).toBe("true");
  });

  it("código de configuração recusado deixa o campo com erro e preserva celular e senha", async () => {
    mocks.adminSetup.mockRejectedValueOnce(new ApiError("Código inválido", 400, "invalid_setup_code", null));
    render(<AdminSetupPage />);

    fireEvent.change(screen.getByLabelText("Código de configuração"), { target: { value: "ABC123" } });
    fireEvent.change(screen.getByLabelText("Celular do admin"), { target: { value: "11999999999" } });
    fireEvent.change(screen.getByLabelText("Senha do admin"), { target: { value: "Senha123" } });
    fireEvent.click(screen.getByRole("button", { name: "Criar acesso do admin" }));

    await waitFor(() => {
      expect(screen.getByText("Código de configuração inválido. Confira com quem opera o servidor.")).toBeTruthy();
    });
    expect((screen.getByLabelText("Código de configuração") as HTMLInputElement).value).toBe("");
    expect(screen.getByLabelText("Código de configuração").getAttribute("aria-invalid")).toBe("true");
    expect((screen.getByLabelText("Celular do admin") as HTMLInputElement).value).toBe("11999999999");
    expect((screen.getByLabelText("Senha do admin") as HTMLInputElement).value).toBe("Senha123");
    expect(mocks.adminSetup).toHaveBeenCalledWith("ABC123", "11999999999", "Senha123");
  });

  it("código de recuperação recusado mantém o mapeamento de erro da API", async () => {
    mocks.adminRecovery.mockRejectedValueOnce(new ApiError("Código inválido", 400, "invalid_recovery_code", null));
    window.history.replaceState({}, "", "/configuracao-inicial?aba=recuperar");
    render(<AdminSetupPage />);

    await waitFor(() => expect(screen.getByLabelText("Código de recuperação")).toBeTruthy());
    fireEvent.change(screen.getByLabelText("Código de recuperação"), { target: { value: "REC123" } });
    fireEvent.change(screen.getByLabelText("Celular do admin"), { target: { value: "11999999999" } });
    fireEvent.change(screen.getByLabelText("Nova senha do admin"), { target: { value: "Senha123" } });
    fireEvent.click(screen.getByRole("button", { name: "Trocar senha do admin" }));

    await waitFor(() => {
      expect(screen.getByText("Código de recuperação inválido. Confira com quem opera o servidor.")).toBeTruthy();
    });
    expect(screen.getByLabelText("Código de recuperação").getAttribute("aria-invalid")).toBe("true");
    expect((screen.getByLabelText("Celular do admin") as HTMLInputElement).value).toBe("11999999999");
    expect((screen.getByLabelText("Nova senha do admin") as HTMLInputElement).value).toBe("Senha123");
    expect(mocks.adminRecovery).toHaveBeenCalledWith("REC123", "11999999999", "Senha123");
  });

  it("rodapé lembra a senha com link para o login", () => {
    render(<AdminSetupPage />);

    expect(screen.getByText(/Lembrou a senha\?/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Entrar" }).getAttribute("href")).toBe("/login");
  });
});
