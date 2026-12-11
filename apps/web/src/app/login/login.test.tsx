// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import LoginPage from "./page";

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  applyUser: vi.fn(),
  login: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mocks.replace }),
}));

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, api: { ...actual.api, login: mocks.login } };
});

vi.mock("@/lib/useSession", () => ({
  useSession: () => ({ applyUser: mocks.applyUser }),
}));

beforeEach(() => {
  mocks.login.mockReset();
  mocks.replace.mockReset();
  mocks.applyUser.mockReset();
});

afterEach(cleanup);

function submitLogin() {
  const button = screen.getByRole("button", { name: "Entrar" });
  const form = button.closest("form");
  if (!form) throw new Error("form de login não encontrado");
  fireEvent.submit(form);
}

describe("login no visual novo", () => {
  it("mostra marca, subtítulo neutro, campos, link de cadastro e o texto de sessão de 28 dias", () => {
    render(<LoginPage />);

    const title = screen.getByRole("heading", { level: 1, name: /FUTEBOL ATEMPORAL/ });
    expect(title.className).toContain("font-display");
    expect(title.className).toContain("italic");
    expect(title.className).toContain("uppercase");
    expect(screen.getByText("ATEMPORAL").className).toContain("text-fg-brand");

    expect(screen.getByText("Lista, sorteio e súmula da sua pelada")).toBeTruthy();
    expect(screen.queryByText(/Pelada de quinta/)).toBeNull();
    expect(screen.queryByText(/Arena Pombal/)).toBeNull();
    expect(screen.getByLabelText("Celular")).toBeTruthy();
    expect(screen.getByLabelText("Senha")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Entrar" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Cadastre-se" }).getAttribute("href")).toBe("/cadastro");
    expect(
      screen.getByText("Sessão ativa por 28 dias · Confirme presença, veja os times e pague a diária."),
    ).toBeTruthy();
  });

  it("aplica a máscara brasileira no celular", () => {
    render(<LoginPage />);
    const phone = screen.getByLabelText("Celular") as HTMLInputElement;
    fireEvent.change(phone, { target: { value: "11999998888" } });
    expect(phone.value).toBe("(11) 99999-8888");
  });

  it("alterna a visibilidade da senha", () => {
    render(<LoginPage />);
    expect((screen.getByLabelText("Senha") as HTMLInputElement).type).toBe("password");
    fireEvent.click(screen.getByRole("button", { name: "Mostrar senha" }));
    expect((screen.getByLabelText("Senha") as HTMLInputElement).type).toBe("text");
    fireEvent.click(screen.getByRole("button", { name: "Ocultar senha" }));
    expect((screen.getByLabelText("Senha") as HTMLInputElement).type).toBe("password");
  });

  it("envio vazio mostra a mensagem, marca os campos e não chama a API", () => {
    render(<LoginPage />);
    submitLogin();

    expect(screen.getByRole("alert").textContent).toBe("Preencha celular e senha para entrar.");
    const phone = screen.getByLabelText("Celular");
    const password = screen.getByLabelText("Senha");
    for (const field of [phone, password]) {
      expect(field.getAttribute("aria-invalid")).toBe("true");
      expect(field.getAttribute("aria-describedby")).toContain("login-erro");
      expect(field.className).toContain("fa-shake");
    }
    expect(document.activeElement).toBe(phone);
    expect(mocks.login).not.toHaveBeenCalled();
  });

  it("erro da API aparece acima do botão e devolve o foco ao celular", async () => {
    mocks.login.mockRejectedValueOnce(new ApiError("Login falhou", 401, "invalid_credentials", null));
    render(<LoginPage />);
    const phone = screen.getByLabelText("Celular");
    fireEvent.change(phone, { target: { value: "(11) 99999-8888" } });
    fireEvent.change(screen.getByLabelText("Senha"), { target: { value: "Senha123" } });
    submitLogin();

    const message = await screen.findByText("Celular ou senha inválidos.");
    expect(mocks.login).toHaveBeenCalledWith("11999998888", "Senha123");
    expect(document.activeElement).toBe(phone);

    const button = screen.getByRole("button", { name: "Entrar" });
    expect(message.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("login válido aplica o usuário e abre a home", async () => {
    mocks.login.mockResolvedValueOnce({ id: "u1" });
    render(<LoginPage />);
    fireEvent.change(screen.getByLabelText("Celular"), { target: { value: "11999998888" } });
    fireEvent.change(screen.getByLabelText("Senha"), { target: { value: "Senha123" } });
    submitLogin();

    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/"));
    expect(mocks.login).toHaveBeenCalledWith("11999998888", "Senha123");
    expect(mocks.applyUser).toHaveBeenCalledWith({ id: "u1" });
  });

  it("'Esqueceu a senha?' explica a redefinição pelo admin e leva à recuperação", () => {
    render(<LoginPage />);
    expect(screen.queryByText(/Jogadores pedem a redefinição/)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Esqueceu a senha?" }));

    expect(screen.getByText(/Jogadores pedem a redefinição da senha ao admin do grupo/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Recuperar acesso do admin" }).getAttribute("href")).toBe(
      "/configuracao-inicial?aba=recuperar",
    );
  });
});
