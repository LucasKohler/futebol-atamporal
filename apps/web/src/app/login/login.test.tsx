// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import LoginPage from "./page";

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  applyUser: vi.fn(),
  login: vi.fn(),
  lookupPhone: vi.fn(),
  firstAccess: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mocks.replace }),
}));

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, api: { ...actual.api, login: mocks.login, lookupPhone: mocks.lookupPhone, firstAccess: mocks.firstAccess } };
});

vi.mock("@/lib/useSession", () => ({
  useSession: () => ({ applyUser: mocks.applyUser }),
}));

beforeEach(() => {
  mocks.login.mockReset();
  mocks.lookupPhone.mockReset();
  mocks.firstAccess.mockReset();
  window.history.replaceState(null, "", "/login");
  mocks.replace.mockReset();
  mocks.applyUser.mockReset();
});

afterEach(cleanup);

const PHONE = "11999998888";

function submit(button: string) {
  const form = screen.getByRole("button", { name: button }).closest("form");
  if (!form) throw new Error("form de login não encontrado");
  fireEvent.submit(form);
}

const typePhone = (value = PHONE) => fireEvent.change(screen.getByLabelText("Celular"), { target: { value } });
const typePassword = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

/** Passa da etapa do celular com a resposta dada pela API. */
async function continueAs(status: "password" | "first_access") {
  mocks.lookupPhone.mockResolvedValueOnce({ status });
  render(<LoginPage />);
  typePhone();
  submit("Continuar");
  return screen.findByLabelText(status === "password" ? "Senha" : "Nova senha");
}

describe("login: etapa do celular", () => {
  it("mostra a marca, só o celular e o texto de sessão, sem cadastro aberto", () => {
    render(<LoginPage />);

    const title = screen.getByRole("heading", { level: 1, name: /FUTEBOL ATEMPORAL/ });
    expect(title.className).toContain("font-display");
    expect(screen.getByText("ATEMPORAL").className).toContain("text-fg-brand");
    expect(screen.getByText("Lista, sorteio e súmula da sua pelada")).toBeTruthy();
    expect(screen.queryByText(/Pelada de quinta/)).toBeNull();
    expect(screen.getByLabelText("Celular")).toBeTruthy();
    expect(screen.queryByLabelText("Senha")).toBeNull();
    expect(screen.getByRole("button", { name: "Continuar" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Cadastre-se" })).toBeNull();
    expect(screen.getByText("Sessão ativa por 28 dias · Confirme presença, veja os times e pague a diária.")).toBeTruthy();
  });

  it("aplica a máscara brasileira no celular", () => {
    render(<LoginPage />);
    typePhone();
    expect((screen.getByLabelText("Celular") as HTMLInputElement).value).toBe("(11) 99999-8888");
  });

  it.each([
    ["", "Informe o celular."],
    ["119", "Celular inválido. Use DDD + número."],
  ])("celular %j não chama a API e marca o campo", (value, message) => {
    render(<LoginPage />);
    if (value) typePhone(value);
    submit("Continuar");

    const phone = screen.getByLabelText("Celular");
    expect(screen.getByRole("alert").textContent).toBe(message);
    expect(phone.getAttribute("aria-invalid")).toBe("true");
    expect(phone.getAttribute("aria-describedby")).toBe("login-erro");
    expect(document.activeElement).toBe(phone);
    expect(mocks.lookupPhone).not.toHaveBeenCalled();
  });

  it("celular fora do grupo é recusado e não abre senha nem cadastro", async () => {
    mocks.lookupPhone.mockResolvedValueOnce({ status: "unknown" });
    render(<LoginPage />);
    typePhone();
    submit("Continuar");

    expect((await screen.findByRole("alert")).textContent).toContain("Este celular não está no grupo.");
    expect(mocks.lookupPhone).toHaveBeenCalledWith(PHONE);
    expect(screen.queryByLabelText(/senha/i)).toBeNull();
  });

  it.each([
    [429, "limite de consultas"],
    [404, "API ainda sem a consulta"],
  ])("%i (%s) não barra quem já tem conta: segue para a senha e orienta quem não tem", async (status) => {
    mocks.lookupPhone.mockRejectedValueOnce(new ApiError("falhou", status, null, null));
    render(<LoginPage />);
    typePhone();
    submit("Continuar");
    expect(await screen.findByLabelText("Senha")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain("Se ainda não criou uma, espere um minuto");
  });

  it("celular preenchido pelo aparelho com +55 não vira outro número", async () => {
    mocks.lookupPhone.mockResolvedValueOnce({ status: "password" });
    render(<LoginPage />);
    typePhone("+55 11 99999-8888");
    submit("Continuar");
    await screen.findByLabelText("Senha");
    expect(mocks.lookupPhone).toHaveBeenCalledWith(PHONE);
  });

  it("falha de rede mostra o erro e continua no celular", async () => {
    mocks.lookupPhone.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    render(<LoginPage />);
    typePhone();
    submit("Continuar");
    expect((await screen.findByRole("alert")).textContent).toBe("Não foi possível continuar. Tente de novo.");
    expect(screen.getByRole("button", { name: "Continuar" })).toBeTruthy();
  });

  it("link do WhatsApp preenche o celular e tira o número do endereço", () => {
    window.history.replaceState(null, "", "/login?origem=1#cel=5511999998888");
    render(<LoginPage />);
    expect((screen.getByLabelText("Celular") as HTMLInputElement).value).toBe("(11) 99999-8888");
    expect(window.location.hash).toBe("");
    expect(window.location.search).toBe("?origem=1");
    expect(mocks.lookupPhone).not.toHaveBeenCalled();
  });

  it("link aberto com o login já na tela troca o celular", async () => {
    await continueAs("password");
    window.history.replaceState(null, "", "/login#cel=11977776666");
    fireEvent(window, new HashChangeEvent("hashchange"));
    expect((screen.getByLabelText("Celular") as HTMLInputElement).value).toBe("(11) 97777-6666");
    expect(screen.getByRole("button", { name: "Continuar" })).toBeTruthy();
  });
});

describe("login: conta já ativada", () => {
  it("pede a senha com foco no campo e entra", async () => {
    const password = await continueAs("password");
    expect(document.activeElement).toBe(password);
    expect((screen.getByLabelText("Celular") as HTMLInputElement).readOnly).toBe(true);
    expect(screen.queryByRole("list", { name: "Requisitos da senha" })).toBeNull();

    mocks.login.mockResolvedValueOnce({ id: "u1" });
    typePassword("Senha", "Senha123");
    submit("Entrar");
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/"));
    expect(mocks.login).toHaveBeenCalledWith(PHONE, "Senha123");
    expect(mocks.applyUser).toHaveBeenCalledWith({ id: "u1" });
    expect(mocks.firstAccess).not.toHaveBeenCalled();
  });

  it("senha vazia não chama a API", async () => {
    const password = await continueAs("password");
    submit("Entrar");
    expect(screen.getByRole("alert").textContent).toBe("Informe a senha.");
    expect(password.getAttribute("aria-invalid")).toBe("true");
    expect(mocks.login).not.toHaveBeenCalled();
  });

  it("erro da API aparece acima do botão e devolve o foco à senha", async () => {
    const password = await continueAs("password");
    mocks.login.mockRejectedValueOnce(new ApiError("Login falhou", 401, "invalid_credentials", null));
    typePassword("Senha", "Errada123");
    submit("Entrar");

    const message = await screen.findByText("Celular ou senha inválidos.");
    expect(document.activeElement).toBe(password);
    const button = screen.getByRole("button", { name: "Entrar" });
    expect(message.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("alterna a visibilidade da senha", async () => {
    const password = (await continueAs("password")) as HTMLInputElement;
    fireEvent.click(screen.getByRole("button", { name: "Mostrar senha" }));
    expect(password.type).toBe("text");
    fireEvent.click(screen.getByRole("button", { name: "Ocultar senha" }));
    expect(password.type).toBe("password");
  });

  it("'Trocar celular' volta à primeira etapa e descarta a senha digitada", async () => {
    await continueAs("password");
    typePassword("Senha", "Senha123");
    fireEvent.click(screen.getByRole("button", { name: "Trocar celular" }));
    expect((screen.getByLabelText("Celular") as HTMLInputElement).readOnly).toBe(false);
    expect(screen.queryByLabelText("Senha")).toBeNull();

    mocks.lookupPhone.mockResolvedValueOnce({ status: "password" });
    submit("Continuar");
    expect(((await screen.findByLabelText("Senha")) as HTMLInputElement).value).toBe("");
  });

  it("'Esqueceu a senha?' explica a redefinição pelo admin e leva à recuperação", async () => {
    await continueAs("password");
    fireEvent.click(screen.getByRole("button", { name: "Esqueceu a senha?" }));
    expect(screen.getByText(/Jogadores pedem a redefinição da senha ao admin do grupo/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Recuperar acesso do admin" }).getAttribute("href")).toBe("/configuracao-inicial?aba=recuperar");
  });
});

describe("login: primeiro acesso", () => {
  it("mostra as regras, cria a senha e entra", async () => {
    await continueAs("first_access");
    expect(screen.getByRole("heading", { name: "Criar senha" })).toBeTruthy();
    expect(screen.getByRole("list", { name: "Requisitos da senha" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Esqueceu a senha?" })).toBeNull();

    mocks.firstAccess.mockResolvedValueOnce({ id: "u2" });
    typePassword("Nova senha", "Senha1234");
    submit("Criar senha e entrar");
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/"));
    expect(mocks.firstAccess).toHaveBeenCalledWith(PHONE, "Senha1234");
    expect(mocks.applyUser).toHaveBeenCalledWith({ id: "u2" });
    expect(mocks.login).not.toHaveBeenCalled();
  });

  it("senha fora da regra diz o que falta e não chama a API", async () => {
    await continueAs("first_access");
    typePassword("Nova senha", "abcdefg");
    submit("Criar senha e entrar");
    expect(screen.getByRole("alert").textContent).toBe("A senha precisa ter 8 caracteres ou mais, uma letra maiúscula e um número.");
    expect(mocks.firstAccess).not.toHaveBeenCalled();
  });

  it("celular trocado pelo admin nesse meio-tempo volta à primeira etapa com foco", async () => {
    await continueAs("first_access");
    mocks.firstAccess.mockRejectedValueOnce(new ApiError("x", 404, "unknown_phone", null));
    typePassword("Nova senha", "Senha1234");
    submit("Criar senha e entrar");
    expect(await screen.findByText(/Este celular não está no grupo/)).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByLabelText("Celular"));
  });

  it("conta ativada nesse meio-tempo vai para o login com senha", async () => {
    await continueAs("first_access");
    mocks.firstAccess.mockRejectedValueOnce(new ApiError("x", 409, "already_activated", null));
    typePassword("Nova senha", "Senha1234");
    submit("Criar senha e entrar");
    expect(await screen.findByText("Esta conta já tem senha. Entre com ela.")).toBeTruthy();
    expect((screen.getByLabelText("Senha") as HTMLInputElement).value).toBe("");
    expect(mocks.replace).not.toHaveBeenCalled();
  });
});
