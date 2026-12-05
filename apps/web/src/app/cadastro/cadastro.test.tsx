// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import RegisterPage from "./page";

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  applyUser: vi.fn(),
  register: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mocks.replace }),
}));

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, api: { ...actual.api, register: mocks.register } };
});

vi.mock("@/lib/useSession", () => ({
  useSession: () => ({ applyUser: mocks.applyUser }),
}));

beforeEach(() => {
  mocks.register.mockReset();
  mocks.replace.mockReset();
  mocks.applyUser.mockReset();
});

afterEach(cleanup);

function rules() {
  return screen.getByRole("list", { name: "Requisitos da senha" });
}

function rule(label: string) {
  const item = within(rules()).getByText(label).closest("li");
  if (!item) throw new Error(`regra ${label} não encontrada`);
  return item;
}

function submitRegister() {
  fireEvent.submit(screen.getByRole("button", { name: "Cadastrar" }).closest("form")!);
}

describe("cadastro no visual novo", () => {
  it("mostra marca, título, 'Nome ou apelido' com aviso, celular e senha", () => {
    render(<RegisterPage />);

    expect(screen.getByRole("heading", { level: 1, name: /FUTEBOL ATEMPORAL/ })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: "Criar conta" })).toBeTruthy();
    expect(screen.getByLabelText("Nome ou apelido")).toBeTruthy();
    expect(screen.getByText("O nome não pode ser alterado depois.")).toBeTruthy();
    expect(screen.getByLabelText("Celular")).toBeTruthy();
    expect(screen.getByLabelText("Senha")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Entrar" }).getAttribute("href")).toBe("/login");
  });

  it("aplica a máscara brasileira no celular", () => {
    render(<RegisterPage />);
    const phone = screen.getByLabelText("Celular") as HTMLInputElement;
    fireEvent.change(phone, { target: { value: "11999998888" } });
    expect(phone.value).toBe("(11) 99999-8888");
  });

  it("checklist atualiza em tempo real com check_circle só nas regras cumpridas", () => {
    render(<RegisterPage />);
    fireEvent.change(screen.getByLabelText("Senha"), { target: { value: "abcdefgH" } });

    for (const label of ["8+ caracteres", "1 maiúscula", "1 minúscula"]) {
      expect(rule(label).className).toContain("text-success");
      expect(rule(label).querySelector('svg[data-icon="check_circle"]')).toBeTruthy();
    }
    expect(rule("1 número").className).not.toContain("text-success");
    expect(rule("1 número").querySelector('svg[data-icon="radio_button_unchecked"]')).toBeTruthy();
  });

  it("'Cadastrar' fica desabilitado com o motivo anunciado até cumprir todas as regras", () => {
    render(<RegisterPage />);
    const button = screen.getByRole("button", { name: "Cadastrar" });
    expect(button).toHaveProperty("disabled", true);
    expect(button.getAttribute("aria-describedby")).toContain("password-regras");
    expect(button.getAttribute("aria-describedby")).toContain("cadastro-motivo");
    expect(screen.getByText("Informe a senha.")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Senha"), { target: { value: "abcdefgH" } });
    expect(button).toHaveProperty("disabled", true);
    expect(screen.getByText("A senha precisa ter um número.")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Senha"), { target: { value: "abcdefgH1" } });
    expect(button).toHaveProperty("disabled", false);
    expect(button.getAttribute("aria-describedby")).toBeNull();
  });

  it("sem nome não chama a API, mostra o erro e foca o campo", () => {
    render(<RegisterPage />);
    fireEvent.change(screen.getByLabelText("Senha"), { target: { value: "Senha123" } });
    submitRegister();

    expect(screen.getByRole("alert").textContent).toBe("Informe o nome.");
    const name = screen.getByLabelText("Nome ou apelido");
    expect(name.getAttribute("aria-invalid")).toBe("true");
    expect(name.className).toContain("fa-shake");
    expect(document.activeElement).toBe(name);
    expect(mocks.register).not.toHaveBeenCalled();
  });

  it("alterna a visibilidade da senha", () => {
    render(<RegisterPage />);
    expect((screen.getByLabelText("Senha") as HTMLInputElement).type).toBe("password");
    fireEvent.click(screen.getByRole("button", { name: "Mostrar senha" }));
    expect((screen.getByLabelText("Senha") as HTMLInputElement).type).toBe("text");
  });

  it("cadastro válido envia os dados normalizados e abre a home", async () => {
    mocks.register.mockResolvedValueOnce({ id: "u1" });
    render(<RegisterPage />);
    fireEvent.change(screen.getByLabelText("Nome ou apelido"), { target: { value: "Lucas" } });
    fireEvent.change(screen.getByLabelText("Celular"), { target: { value: "11999998888" } });
    fireEvent.change(screen.getByLabelText("Senha"), { target: { value: "Senha123" } });
    submitRegister();

    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/"));
    expect(mocks.register).toHaveBeenCalledWith("11999998888", "Lucas", "Senha123");
    expect(mocks.applyUser).toHaveBeenCalledWith({ id: "u1" });
  });
});
