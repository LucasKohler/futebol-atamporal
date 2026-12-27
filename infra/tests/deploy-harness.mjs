#!/usr/bin/env node
// Harness offline dos contratos de deploy da API (tarefa 5.1).
//
// Uso:
//   node infra/tests/deploy-harness.mjs
//   node infra/tests/deploy-harness.mjs --self-test
//   node infra/tests/deploy-harness.mjs --filter "smoke"
//   node infra/tests/deploy-harness.mjs --list
//
// O harness não acessa GCP, GitHub, Docker real, rede ou segredos. Ele lê o
// workflow e o script de deploy e executa o script com `gcloud`, `docker` e
// `curl` simulados em infra/tests/fixtures/deploy/bin.
//
// Estado esperado até 5.2–5.4: os testes de contrato falham com diagnóstico
// explícito (arquivos de produção ainda ausentes); os self-tests passam.

import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseYaml } from "./deploy-yaml.mjs";

const HARNESS_DIR = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HARNESS_DIR, "..", "..");
const WORKFLOW = join(ROOT, ".github", "workflows", "deploy-api.yml");
const SCRIPT = join(ROOT, "infra", "deploy-api.sh");
const FIXTURES = join(HARNESS_DIR, "fixtures", "deploy");
const BIN = join(FIXTURES, "bin");
const TMP_ROOT = join(FIXTURES, ".tmp");
const DIGEST = "sha256:" + "c".repeat(64);
const COMMIT = "1".repeat(40);
const OTHER_COMMIT = "2".repeat(40);

const argv = process.argv.slice(2);
const SELF_ONLY = argv.includes("--self-test");
const LIST_ONLY = argv.includes("--list");
const KEEP = argv.includes("--keep");
const FILTER = valueOf("--filter");

class ContractError extends Error {
  constructor(message, hint) {
    super(message);
    this.name = "ContractError";
    this.hint = hint;
  }
}

function valueOf(flag) {
  const prefix = flag + "=";
  const found = argv.find((item) => item.startsWith(prefix));
  if (found) return found.slice(prefix.length);
  const index = argv.indexOf(flag);
  return index >= 0 ? argv[index + 1] : undefined;
}

function rel(path) {
  return relative(ROOT, path).split("\\").join("/");
}

function isTrue(value) {
  return value === true || value === "true" || value === "True";
}

function asArray(value) {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

function readWorkflowFrom(path) {
  if (!existsSync(path)) {
    throw new ContractError(
      `Contrato pendente (tarefa 5.2): ${rel(path)} não existe. O harness não consegue validar gatilhos, OIDC, migração, smokes ou versões sem o workflow de produção.`,
      "A tarefa 5.2 deve criar .github/workflows/deploy-api.yml; as tarefas 5.3 e 5.4 completam migração, promoção e smokes."
    );
  }
  const text = readFileSync(path, "utf8");
  try {
    return { text, doc: parseYaml(text, { source: rel(path) }) };
  } catch (error) {
    throw new ContractError(`Workflow inválido para o leitor YAML do harness: ${error.message}`);
  }
}

let workflowCache;
function workflow() {
  if (!workflowCache) workflowCache = readWorkflowFrom(WORKFLOW);
  return workflowCache;
}

function deployJob() {
  const { doc } = workflow();
  const job = doc?.jobs?.deploy;
  if (!job || typeof job !== "object") {
    throw new ContractError(
      "Contrato pendente: o workflow não define jobs.deploy.",
      "O job de deploy deve conter checkout, testes, WIF, preflight, build, release e smokes."
    );
  }
  return job;
}

function steps() {
  const job = deployJob();
  if (!Array.isArray(job.steps) || job.steps.length === 0) {
    throw new ContractError("Contrato pendente: jobs.deploy.steps está ausente ou vazio.");
  }
  return job.steps;
}

function runOf(step) {
  return String(step?.run ?? "");
}

function stepLabel(step) {
  return String(step?.name ?? step?.id ?? step?.uses ?? "(sem nome)");
}

function findStepIndex(list, pattern) {
  return list.findIndex((step) => pattern.test(runOf(step)));
}

function findUses(list, prefix) {
  return list.filter((step) => String(step?.uses ?? "").startsWith(prefix));
}

function collectUses(value, found = []) {
  if (Array.isArray(value)) {
    for (const item of value) collectUses(item, found);
  } else if (value && typeof value === "object") {
    for (const [key, item] of Object.entries(value)) {
      if (key === "uses" && typeof item === "string") found.push(item);
      else collectUses(item, found);
    }
  }
  return found;
}

function requireScript() {
  if (!existsSync(SCRIPT)) {
    throw new ContractError(
      `Contrato pendente (tarefa 5.2): ${rel(SCRIPT)} não existe. O comportamento de migração, promoção, quota, fases, smokes e resumo não pode ser executado offline.`,
      "A tarefa 5.2 cria o script; 5.3 e 5.4 completam as fases e os smokes. O contrato de comandos está em infra/tests/fixtures/deploy/README.md."
    );
  }
  return readFileSync(SCRIPT, "utf8");
}

function assert(condition, message, hint) {
  if (!condition) throw new ContractError(message, hint);
}

function assertEqual(actual, expected, message) {
  if (actual !== expected) {
    throw new ContractError(`${message}\n  esperado: ${JSON.stringify(expected)}\n  recebido: ${JSON.stringify(actual)}`);
  }
}

function hasFlag(args, name, value) {
  if (value === undefined) {
    return args.some((arg) => arg === name || arg.startsWith(name + "="));
  }
  for (let index = 0; index < args.length; index++) {
    if (args[index] === name && args[index + 1] === value) return true;
    if (args[index] === `${name}=${value}`) return true;
  }
  return false;
}

function includesAll(text, needles, message) {
  const normalized = String(text).toLowerCase();
  for (const needle of needles) {
    assert(normalized.includes(String(needle).toLowerCase()), `${message}: não encontrei "${needle}"`);
  }
}

class TestRun {
  constructor() {
    this.dirRel = `infra/tests/fixtures/deploy/.tmp/${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    this.dirAbs = join(ROOT, this.dirRel);
    mkdirSync(this.dirAbs, { recursive: true });
  }

  path(name) {
    return join(this.dirAbs, name);
  }

  write(name, content) {
    mkdirSync(dirname(this.path(name)), { recursive: true });
    writeFileSync(this.path(name), content, "utf8");
    return this.path(name);
  }

  read(name) {
    const target = this.path(name);
    return existsSync(target) ? readFileSync(target, "utf8") : "";
  }

  calls() {
    const text = this.read("calls.jsonl");
    return text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        try {
          return JSON.parse(line);
        } catch {
          return { tool: "invalid-json", line };
        }
      });
  }

  cleanup() {
    if (!KEEP) rmSync(this.dirAbs, { recursive: true, force: true });
  }
}

function fakeEnv(run, scenario, env = {}) {
  run.write("scenario.json", JSON.stringify(scenario ?? {}, null, 2));
  run.write("calls.jsonl", "");
  run.write("summary.md", "");
  run.write("github-output", "");
  run.write("github-env", "");
  const custom = {
    PATH: `${BIN}${process.platform === "win32" ? ";" : ":"}${process.env.PATH ?? ""}`,
    DEPLOY_FAKE_CALLS: `${run.dirRel}/calls.jsonl`,
    DEPLOY_FAKE_STATE: run.dirRel,
    DEPLOY_FAKE_SCENARIO: `${run.dirRel}/scenario.json`,
    DEPLOY_FAKE_FIXTURES: "infra/tests/fixtures/deploy",
    GITHUB_ENV: `${run.dirRel}/github-env`,
    GITHUB_OUTPUT: `${run.dirRel}/github-output`,
    GITHUB_STEP_SUMMARY: `${run.dirRel}/summary.md`,
    BASH_ENV: "infra/tests/fixtures/deploy/bin/prepend-path.sh",
    SMOKE_DELAY_SECONDS: "0",
    SMOKE_RETRIES: "3",
    ...env,
  };
  // WSL só repassa ao bash as variáveis listadas em WSLENV. Em Linux isso é
  // inócuo; no Windows garante que os fixtures recebam o cenário e os caminhos.
  const names = Object.keys(custom).filter((name) => name !== "WSLENV" && name !== "PATH");
  custom.WSLENV = [process.env.WSLENV, ...names].filter(Boolean).join(":");
  return custom;
}

function spawnBash(args, env) {
  const result = spawnSync("bash", args, {
    cwd: ROOT,
    env,
    encoding: "utf8",
    timeout: 90_000,
    maxBuffer: 10 * 1024 * 1024,
  });
  if (result.error) {
    throw new ContractError(
      `Não foi possível executar bash: ${result.error.message}`,
      "O harness precisa de bash (WSL, Git Bash ou Linux) para executar o script de deploy."
    );
  }
  return result;
}

function runDeploy(command, { env = {}, scenario = {} } = {}) {
  requireScript();
  const run = new TestRun();
  const merged = fakeEnv(run, scenario, env);
  const result = spawnBash(["infra/deploy-api.sh", ...command], merged);
  const calls = run.calls();
  const summaryText = run.read("summary.md");
  const envText = run.read("github-env");
  const outputText = run.read("github-output");
  if (!KEEP) run.cleanup();
  return {
    status: result.status,
    signal: result.signal,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
    calls,
    env: merged,
    run,
    outputFile() {
      return outputText;
    },
    envFile() {
      return envText;
    },
    summary() {
      return summaryText;
    },
  };
}

function runFake(tool, args, { scenario = {}, env = {}, run = null } = {}) {
  const active = run ?? new TestRun();
  const merged = fakeEnv(active, scenario, env);
  const result = spawnBash([`infra/tests/fixtures/deploy/bin/${tool}`, ...args], merged);
  return {
    status: result.status,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
    calls: active.calls(),
    run: active,
    cleanup: () => active.cleanup(),
  };
}

function requireZero(result, label) {
  if (result.status !== 0) {
    throw new ContractError(
      `${label} falhou (exit=${result.status}).\n--- stdout ---\n${result.stdout}\n--- stderr ---\n${result.stderr}\n--- chamadas ---\n${JSON.stringify(result.calls, null, 2)}`
    );
  }
}

function requireNonZero(result, label, marker) {
  if (result.status === 0) {
    throw new ContractError(
      `${label} deveria falhar, mas saiu com 0.\n--- stdout ---\n${result.stdout}\n--- chamadas ---\n${JSON.stringify(result.calls, null, 2)}`
    );
  }
  if (marker) {
    includesAll(result.stderr + "\n" + result.stdout, [marker], `${label}: diagnóstico ausente`);
  }
}

function callsOf(result, kind) {
  return result.calls.filter((call) => call.kind === kind);
}

function assertOrder(calls, kinds, label) {
  const positions = kinds.map((kind) => calls.findIndex((call) => call.kind === kind));
  for (let index = 0; index < kinds.length; index++) {
    assert(positions[index] >= 0, `${label}: chamada ${kinds[index]} ausente. Chamadas: ${calls.map((c) => c.kind).join(", ")}`);
  }
  for (let index = 1; index < positions.length; index++) {
    assert(
      positions[index] > positions[index - 1],
      `${label}: ordem inválida; ${kinds[index - 1]} deveria vir antes de ${kinds[index]}. Chamadas: ${calls.map((c) => c.kind).join(", ")}`
    );
  }
}

// Formato de chave pública VAPID (87 caracteres em base64url, começando em B); valor fictício.
const VAPID_PUBLIC_KEY = `B${"a".repeat(86)}`;

function releaseEnv(overrides = {}) {
  return {
    PROJECT_ID: "deploy-test",
    REGION: "us-east1",
    SERVICE_NAME: "futebol-api",
    JOB_NAME: "futebol-api-migrate",
    IMAGE_URI: "us-east1-docker.pkg.dev/deploy-test/repo/futebol-api",
    IMAGE_DIGEST: DIGEST,
    COMMIT_SHA: COMMIT,
    LATEST_COMMIT_SHA: COMMIT,
    PHASE: "production",
    SECRET_DB_POOLED: "projects/deploy-test/secrets/neon-pooled/versions/3",
    SECRET_DB_DIRECT: "projects/deploy-test/secrets/neon-direct/versions/3",
    SECRET_PFX: "projects/deploy-test/secrets/pfx/versions/2",
    SECRET_PFX_PASSWORD: "projects/deploy-test/secrets/pfx-password/versions/2",
    SECRET_SCHEDULER: "projects/deploy-test/secrets/scheduler/versions/1",
    SEED_ADMIN_PHONE: "11999999999",
    ...overrides,
  };
}

// A referência /versions/N é a forma versionada usada nas variáveis de entrada.
// O desenho usa segredos do mesmo projeto, então a CLI recebe NAME:VERSION; a
// forma qualificada projects/P/secrets/S:VERSION também é válida, mas o script
// recusa explicitamente outro projeto.
function cliSecret(ref) {
  const match = /^projects\/([^/]+)\/secrets\/([^/]+)\/versions\/([0-9]+)$/.exec(String(ref));
  return match ? `${match[2]}:${match[3]}` : String(ref);
}

function basicScenario(overrides = {}) {
  return {
    previousRevision: "futebol-api-00001-anterior",
    candidateRevision: "futebol-api-00002-candidata",
    serviceUrl: "https://api.example",
    migrateExit: 0,
    deployExit: 0,
    trafficExit: 0,
    ...overrides,
  };
}

function buildEnv(overrides = {}) {
  return {
    PROJECT_ID: "deploy-test",
    REGION: "us-east1",
    IMAGE_URI: "us-east1-docker.pkg.dev/deploy-test/repo/futebol-api",
    COMMIT_SHA: COMMIT,
    IMAGE_TAG: `sha-${COMMIT.slice(0, 12)}`,
    GITHUB_REPOSITORY: "LucasKohler/FutebolAtemporal",
    GH_TOKEN: "fake-github-token",
    ARTIFACT_REPOSITORY_BYTES: "0",
    PENDING_CLEANUP_BYTES: "0",
    STORAGE_LIMIT_BYTES: "500000000",
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Testes
// ---------------------------------------------------------------------------

const tests = [];
function test(name, fn, options = {}) {
  tests.push({ name, fn, self: Boolean(options.self) });
}

// --------------------------- self-tests ------------------------------------

test(
  "self: leitor YAML entende gatilhos, passos, fluxos e bloco literal",
  () => {
    const fixture = join(FIXTURES, "workflow-snippet.yml");
    assert(existsSync(fixture), `fixture ausente: ${rel(fixture)}`);
    const doc = parseYaml(readFileSync(fixture, "utf8"), { source: rel(fixture) });
    assertEqual(doc.on.push.branches[0], "main", "branch do push");
    assert(doc.on.workflow_dispatch.inputs.phase.options.includes("production"), "opção production");
    assertEqual(doc.jobs.deploy.steps[1].run.includes("deploy-api.sh preflight"), true, "bloco literal");
    assertEqual(doc.jobs.deploy.permissions["id-token"], "write", "permissão OIDC");
    assertEqual(doc.jobs.deploy.steps[0].with["persist-credentials"], false, "booleano YAML");
  },
  { self: true }
);

test(
  "self: gcloud simulado registra a chamada e respeita falha de migração",
  () => {
    const run = new TestRun();
    try {
      const result = runFake("gcloud", ["run", "jobs", "execute", "demo-job", "--region", "us-east1", "--wait"], {
        scenario: { migrateExit: 7 },
        run,
      });
      assertEqual(result.status, 7, "falha simulada do Job");
      const call = result.calls.find((item) => item.kind === "jobs.execute");
      assert(call, "chamada jobs.execute não registrada");
      assertEqual(call.wait, true, "--wait registrado");
    } finally {
      run.cleanup();
    }
  },
  { self: true }
);

test(
  "self: curl simulado reproduz cold start 503 → 200",
  () => {
    const run = new TestRun();
    try {
      const scenario = JSON.parse(readFileSync(join(FIXTURES, "scenarios", "smoke-cold-start.json"), "utf8"));
      const env = fakeEnv(run, scenario);
      const first = spawnBash(["infra/tests/fixtures/deploy/bin/curl", "-sS", "-w", "%{http_code}", "https://api.example/health/ready"], env);
      const second = spawnBash(["infra/tests/fixtures/deploy/bin/curl", "-sS", "-w", "%{http_code}", "https://api.example/health/ready"], env);
      assertEqual(first.status, 0, "primeiro curl");
      assertEqual(first.stdout.includes("503"), true, "primeiro status 503");
      assertEqual(second.stdout.includes("200"), true, "segundo status 200");
      assert(second.stdout.includes("Healthy"), "segundo corpo Healthy");
    } finally {
      run.cleanup();
    }
  },
  { self: true }
);

test(
  "self: diagnóstico de arquivo de produção ausente é explícito",
  () => {
    let message = "";
    try {
      readWorkflowFrom(join(FIXTURES, "nao-existe", "deploy-api.yml"));
    } catch (error) {
      message = error.message;
    }
    includesAll(message, ["não existe", "5.2"], "diagnóstico do workflow ausente");
  },
  { self: true }
);

test(
  "self: fixtures JSON e arquivos HTTP são válidos",
  () => {
    const scenarioDir = join(FIXTURES, "scenarios");
    for (const name of readdirSync(scenarioDir)) {
      const path = join(scenarioDir, name);
      JSON.parse(readFileSync(path, "utf8"));
      assert(name.endsWith(".json"), `cenário sem .json: ${name}`);
    }
    const httpDir = join(FIXTURES, "http");
    for (const name of readdirSync(httpDir)) {
      const content = readFileSync(join(httpDir, name), "utf8");
      assert(content.length > 0, `resposta HTTP vazia: ${name}`);
    }
  },
  { self: true }
);

// --------------------------- workflow --------------------------------------

test("workflow: push na main com apps/api/** e workflow_dispatch manual", () => {
  const { doc } = workflow();
  const on = doc.on;
  assert(on && typeof on === "object", "workflow sem bloco on:");
  const push = on.push;
  assert(push && typeof push === "object", "workflow sem on.push");
  const branches = asArray(push.branches);
  assertEqual(branches.length, 1, "push deve ter exatamente um branch");
  assertEqual(branches[0], "main", "push deve ser restrito à main");
  const paths = asArray(push.paths);
  assert(paths.includes("apps/api/**"), "on.push.paths deve conter apps/api/**");
  assert(!paths.includes("**"), "on.push.paths não pode publicar a API em qualquer mudança");
  assert(!Object.hasOwn(on, "pull_request"), "workflow de deploy não deve rodar em pull_request");
  assert(on.workflow_dispatch && typeof on.workflow_dispatch === "object", "workflow_dispatch ausente");
  const phase = on.workflow_dispatch.inputs?.phase;
  assert(phase, "workflow_dispatch.inputs.phase ausente");
  assertEqual(phase.type, "choice", "phase deve ser choice");
  assertEqual(
    new Set(asArray(phase.options)).size,
    3,
    "phase deve ter três opções"
  );
  for (const option of ["bootstrap", "remove-admin-setup", "production"]) {
    assert(asArray(phase.options).includes(option), `phase sem a opção ${option}`);
  }
  assertEqual(phase.default, "production", "phase padrão deve ser production");
});

test("workflow: job restrito à main e gate vars.DEPLOY_AUTOMATIC", () => {
  const { doc } = workflow();
  const job = deployJob();
  const condition = String(job.if ?? "");
  assert(
    /(refs\/heads\/main|ref_name\s*==\s*['"]main['"])/.test(condition),
    "jobs.deploy.if deve restringir a refs/heads/main (ou ref_name == 'main')"
  );
  assert(/workflow_dispatch/.test(condition), "jobs.deploy.if deve prever o disparo manual");
  const gateSurface = [condition, ...steps().map((step) => String(step.if ?? ""))].join("\n");
  assert(
    /vars\.DEPLOY_AUTOMATIC/.test(gateSurface),
    "o gate de push deve usar vars.DEPLOY_AUTOMATIC no job ou em um passo anterior ao deploy"
  );
  assert(doc.jobs?.deploy, "jobs.deploy ausente");
});

test("workflow: execução serializada sem cancelar migração", () => {
  const { doc } = workflow();
  const concurrency = doc.concurrency;
  assert(concurrency, "workflow sem concurrency; runs concorrentes podem cancelar migrações");
  if (typeof concurrency === "string") return; // grupo único usa cancel-in-progress=false por padrão
  assert(concurrency.group, "concurrency.group ausente");
  assert(
    !isTrue(concurrency["cancel-in-progress"]),
    "concurrency.cancel-in-progress deve ser false para não interromper migração em andamento"
  );
});

test("workflow: OIDC federado só no job de deploy, sem chave JSON", () => {
  const { doc } = workflow();
  const job = deployJob();
  assertEqual(doc.permissions?.contents, "read", "permissão global contents: read");
  assertEqual(doc.permissions?.["id-token"], undefined, "id-token não pode ser global");
  assertEqual(job.permissions?.contents, "read", "job precisa de contents: read");
  assertEqual(job.permissions?.["id-token"], "write", "job precisa de id-token: write");
  for (const [name, other] of Object.entries(doc.jobs ?? {})) {
    if (name === "deploy") continue;
    assertEqual(other?.permissions?.["id-token"], undefined, `job ${name} não pode federar`);
  }
  const auth = findUses(steps(), "google-github-actions/auth@");
  assertEqual(auth.length, 1, "deve haver um único passo de autenticação WIF");
  const step = auth[0];
  assert(step.with?.workload_identity_provider, "auth sem workload_identity_provider");
  assert(step.with?.service_account, "auth sem service_account");
  assertEqual(step.with?.credentials_json, undefined, "auth não pode usar credentials_json");
  assert(
    /\$\{\{\s*(vars|env)\./.test(String(step.with.workload_identity_provider)),
    "workload_identity_provider deve vir de variável, não de literal"
  );
  assert(
    /\$\{\{\s*(vars|env)\./.test(String(step.with.service_account)),
    "service_account deve vir de variável, não de literal"
  );
  assert(
    !/GOOGLE_APPLICATION_CREDENTIALS/.test(JSON.stringify(steps())),
    "workflow não deve montar chave de service account"
  );
});

test("workflow: migração antes da promoção e sem continue-on-error", () => {
  const list = steps();
  const releaseIndex = findStepIndex(list, /deploy-api\.sh\s+release/);
  assert(releaseIndex >= 0, "passo que chama deploy-api.sh release ausente");
  assert(!isTrue(list[releaseIndex]["continue-on-error"]), "release não pode ignorar falha");
  const cloudIndex = findStepIndex(list, /deploy-api\.sh\s+smoke\s+cloud-run/);
  assert(cloudIndex > releaseIndex, "smoke Cloud Run deve vir depois do release");
  for (let index = 0; index < releaseIndex; index++) {
    assert(
      !/(run\s+services\s+update-traffic|--to-revisions|run\s+deploy\s+.*--tag)/.test(runOf(list[index])),
      `passo "${stepLabel(list[index])}" não pode promover tráfego antes da migração`
    );
  }
});

test("workflow: guarda contra run atrasado antes do release", () => {
  const list = steps();
  const guardIndex = list.findIndex(
    (step) =>
      /LATEST_COMMIT/.test(runOf(step)) &&
      /(ls-remote[^\n]*main|fetch[^\n]*origin[^\n]*main|commits\/main|rev-parse[^\n]*(origin\/main|refs\/heads\/main))/.test(runOf(step))
  );
  assert(guardIndex >= 0, "passo de guarda que consulta a main e define LATEST_COMMIT ausente");
  assertEqual(guardIndex < findStepIndex(list, /deploy-api\.sh\s+release/), true, "guarda deve vir antes do release");
  assert(/(GITHUB_ENV|GITHUB_OUTPUT)/.test(runOf(list[guardIndex])), "guarda deve publicar LATEST_COMMIT para o release");
});

test("workflow: guarda inicial rejeita run obsoleto antes do build", () => {
  const list = steps();
  const guardIndex = list.findIndex(
    (step) =>
      /LATEST_COMMIT_SHA/.test(runOf(step)) &&
      /commits\/main|ls-remote[^\n]*main|fetch[^\n]*origin[^\n]*main/.test(runOf(step))
  );
  assert(guardIndex >= 0, "guarda inicial com consulta à main ausente");
  const guard = runOf(list[guardIndex]);
  assert(/GITHUB_SHA/.test(guard), "guarda inicial precisa comparar o commit do run com a main");
  assert(/exit\s+1/.test(guard), "guarda inicial precisa falhar o run obsoleto");
  assert(
    guardIndex < findStepIndex(list, /deploy-api\.sh\s+build/),
    "a guarda inicial precisa vir antes do build/push"
  );
});

test("workflow: main é revalidada imediatamente antes do build", () => {
  const list = steps();
  const preflightIndex = findStepIndex(list, /deploy-api\.sh\s+preflight/);
  const buildIndex = findStepIndex(list, /deploy-api\.sh\s+build/);
  assert(preflightIndex >= 0, "preflight ausente");
  assert(buildIndex >= 0, "build ausente");
  const guardIndex = list.findIndex(
    (step, index) =>
      index > preflightIndex &&
      index < buildIndex &&
      /LATEST_COMMIT/.test(runOf(step)) &&
      /GITHUB_SHA/.test(runOf(step)) &&
      /exit\s+1/.test(runOf(step))
  );
  assert(
    guardIndex > preflightIndex && guardIndex < buildIndex,
    "deve existir uma revalidação da main entre o preflight e o primeiro upload"
  );
});

test("workflow: preflight de quota antes do build", () => {
  const list = steps();
  const preflightIndex = findStepIndex(list, /deploy-api\.sh\s+preflight/);
  const buildIndex = findStepIndex(list, /deploy-api\.sh\s+build/);
  assert(preflightIndex >= 0, "passo de preflight ausente");
  assert(buildIndex >= 0, "passo de build ausente");
  assert(preflightIndex < buildIndex, "preflight deve vir antes do build");
  assert(!isTrue(list[buildIndex]["continue-on-error"]), "build não pode ignorar falha");
});

test("workflow: três fases de configuração chegam ao release", () => {
  const { doc } = workflow();
  const phase = doc.on?.workflow_dispatch?.inputs?.phase;
  assert(phase, "input phase ausente");
  const list = steps();
  const releaseIndex = findStepIndex(list, /deploy-api\.sh\s+release/);
  assert(releaseIndex >= 0, "release ausente");
  const releaseStep = list[releaseIndex];
  const phaseValue = releaseStep.env?.PHASE ?? deployJob().env?.PHASE;
  assert(phaseValue, "release deve receber PHASE (no passo ou no job)");
  assert(/inputs\.phase/.test(String(phaseValue)), "PHASE deve vir de inputs.phase no disparo manual");
  assert(/production/.test(String(phaseValue)), "PHASE deve ter production como padrão");
});

test("workflow: ações fixadas por SHA e toolchains explícitas", () => {
  const { doc } = workflow();
  const uses = collectUses(doc);
  for (const item of uses) {
    if (item.startsWith("./") || item.startsWith("docker://")) continue;
    assert(
      /@[0-9a-f]{40}$/.test(item),
      `ação sem SHA completo: ${item}. Use a versão fixada por 40 hex, nunca @vN.`
    );
  }
  const list = steps();
  const dotnet = findUses(list, "actions/setup-dotnet@")[0];
  assert(dotnet, "setup-dotnet ausente");
  assert(/^10\./.test(String(dotnet.with?.["dotnet-version"] ?? "")), "dotnet-version 10 explícito ausente");
  const node = findUses(list, "actions/setup-node@")[0];
  if (node) {
    assert(String(node.with?.["node-version"] ?? "").length > 0, "node-version explícito ausente");
  }
  assert(!/:latest\b/.test(workflow().text), "workflow não pode usar tag :latest");
});

test("workflow: dois smokes e falha isolada da Vercel", () => {
  const list = steps();
  const cloudIndex = findStepIndex(list, /deploy-api\.sh\s+smoke\s+cloud-run/);
  const vercelIndex = findStepIndex(list, /deploy-api\.sh\s+smoke\s+vercel/);
  assert(cloudIndex >= 0, "smoke do Cloud Run ausente");
  assert(vercelIndex >= 0, "smoke da Vercel ausente");
  const cloud = list[cloudIndex];
  const vercel = list[vercelIndex];
  assert(!isTrue(cloud["continue-on-error"]), "falha do Cloud Run não pode ser ignorada");
  assertEqual(isTrue(vercel["continue-on-error"]), true, "smoke da Vercel deve ser isolado com continue-on-error");
  assert(vercel.id, "smoke da Vercel precisa de id para o resumo/gate");
  const summaryIndex = findStepIndex(list, /deploy-api\.sh\s+summary/);
  assert(summaryIndex > vercelIndex, "resumo deve vir depois do smoke da Vercel");
  assert(/always\(\)/.test(String(list[summaryIndex].if ?? "")), "resumo deve rodar com if: always()");
  const gateIndex = list.findIndex(
    (step, index) =>
      index > summaryIndex &&
      /always\(\)/.test(String(step.if ?? "")) &&
      new RegExp(String(vercel.id).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).test(runOf(step)) &&
      /failure/.test(runOf(step)) &&
      /exit\s+1/.test(runOf(step))
  );
  assert(gateIndex > summaryIndex, "deve existir um portão final que falhe o run quando a Vercel falhar");
});

test("workflow: release usa o script e não lê segredos", () => {
  const list = steps();
  const release = findStepIndex(list, /deploy-api\.sh\s+release/);
  assert(release >= 0, "release ausente");
  for (const step of list) {
    assert(
      !/gcloud\s+secrets\s+versions\s+access/.test(runOf(step)),
      `passo "${stepLabel(step)}" não pode ler o valor de um segredo`
    );
    assert(
      !/--set-env-vars[^\n]*(ConnectionStrings|DataProtection|MercadoPago)/.test(runOf(step)),
      `passo "${stepLabel(step)}" não pode passar segredo em variável comum`
    );
  }
});

// --------------------------- script estático -------------------------------

test("script: existe e passa em bash -n", () => {
  requireScript();
  const result = spawnBash(["-n", "infra/deploy-api.sh"], { ...process.env });
  assertEqual(result.status, 0, `bash -n falhou: ${result.stderr}`);
});

test("script: configuração de custo zero, digest e migração explícitos", () => {
  const text = requireScript();
  includesAll(
    text,
    [
      "linux/amd64",
      "--migrate-only",
      "--wait",
      "--cpu-throttling",
      "--min-instances=0",
      "--max-instances=2",
      "--set-secrets",
    ],
    "script de deploy"
  );
  for (const forbidden of ["--no-cpu-throttling", "secrets versions access", ":latest"]) {
    assert(!text.includes(forbidden), `script não pode conter ${forbidden}`);
  }
  assert(
    /--min-instances[=\s]+0/.test(text) && /--max-instances[=\s]+2/.test(text),
    "script deve fixar mínimo zero e máximo dois"
  );
});

// --------------------------- comportamento ---------------------------------

test("release: migra antes de promover, usa digest e configura custo zero", () => {
  const result = runDeploy(["release"], { env: releaseEnv(), scenario: basicScenario() });
  requireZero(result, "release");
  const calls = result.calls;
  assertOrder(calls, ["jobs.deploy", "jobs.execute", "run.update", "traffic.update"], "release");
  const jobDeploy = callsOf(result, "jobs.deploy")[0];
  assertEqual(jobDeploy.name, "futebol-api-migrate", "Job alvo");
  assert(String(jobDeploy.image ?? "").includes(DIGEST), "Job deve usar o digest exato");
  assert(
    (jobDeploy.jobArgs ?? []).join(" ").includes("--migrate-only"),
    "Job deve receber --migrate-only"
  );
  const jobExecute = callsOf(result, "jobs.execute")[0];
  assertEqual(jobExecute.wait, true, "execução do Job deve aguardar --wait");
  const deploy = callsOf(result, "run.update")[0];
  assertEqual(deploy.name, "futebol-api", "serviço alvo");
  assert(String(deploy.image ?? "").includes(DIGEST), "serviço deve usar o mesmo digest migrado");
  assert(hasFlag(deploy.argv, "--cpu-throttling"), "serviço deve usar cobrança por requisição");
  assert(hasFlag(deploy.argv, "--min-instances", "0"), "serviço deve ter mínimo zero");
  assert(hasFlag(deploy.argv, "--max-instances", "2"), "serviço deve ter máximo dois");
  assert(hasFlag(deploy.argv, "--no-traffic"), "candidata deve ser criada sem tráfego");
  assert(deploy.secrets?.["ConnectionStrings__Default"] === cliSecret(releaseEnv().SECRET_DB_POOLED), "serviço deve usar Pooled");
  assert(
    deploy.secrets?.["ConnectionStrings__Default"] !== cliSecret(releaseEnv().SECRET_DB_DIRECT),
    "serviço não pode usar Direct"
  );
  assertEqual(jobDeploy.secrets?.["ConnectionStrings__Default"], cliSecret(releaseEnv().SECRET_DB_DIRECT), "Job deve usar Direct");
  assertEqual(Object.hasOwn(jobDeploy.secrets ?? {}, "DataProtection__CertificateBase64"), false, "Job não deve ter PFX");
  const traffic = callsOf(result, "traffic.update")[0];
  assert(String(traffic.toRevisions ?? "").includes("=100"), "tráfego deve ir 100% para a candidata");
  assert(
    String(traffic.toRevisions ?? "").includes("futebol-api-00002-candidata") ||
      String(traffic.toRevisions ?? "").includes(String(deploy.revisionSuffix ?? "")),
    "tráfego deve apontar para a revisão candidata exata"
  );
  const envFile = result.envFile();
  includesAll(
    envFile,
    [
      "PREVIOUS_REVISION",
      "futebol-api-00001-anterior",
      "CANDIDATE_REVISION",
      "futebol-api-00002-candidata",
      "IMAGE_DIGEST",
      DIGEST,
    ],
    "release deve publicar revisões/digest no GITHUB_ENV para o resumo"
  );
  assert(callsOf(result, "secrets.access").length === 0, "harness não pode ler valor de segredo");
});

test("release: falha da migração corta antes de tocar no tráfego", () => {
  const result = runDeploy(["release"], {
    env: releaseEnv(),
    scenario: basicScenario({ migrateExit: 1 }),
  });
  requireNonZero(result, "release com Job falho", "MIGRATION_FAILED");
  assertEqual(callsOf(result, "run.update").length, 0, "não pode publicar revisão após Job falho");
  assertEqual(callsOf(result, "traffic.update").length, 0, "não pode mover tráfego após Job falho");
});

test("release: run atrasado não promove commit anterior", () => {
  const result = runDeploy(["release"], {
    env: releaseEnv({ LATEST_COMMIT_SHA: OTHER_COMMIT }),
    scenario: basicScenario(),
  });
  requireNonZero(result, "release obsoleto", "STALE_RUN");
  for (const kind of ["jobs.deploy", "jobs.execute", "run.update", "traffic.update"]) {
    assertEqual(callsOf(result, kind).length, 0, `run obsoleto não pode executar ${kind}`);
  }
});

test("release: referência de segredo de outro projeto é recusada", () => {
  const result = runDeploy(["release"], {
    env: releaseEnv({ SECRET_DB_POOLED: "projects/outro-projeto/secrets/neon-pooled/versions/3" }),
    scenario: basicScenario(),
  });
  requireNonZero(result, "segredo de outro projeto", "INVALID_SECRET_PROJECT");
  assertEqual(result.calls.length, 0, "referência de outro projeto não pode chamar gcloud/docker/curl");
});

test("release: versão não numérica ou latest é recusada antes de qualquer comando", () => {
  const result = runDeploy(["release"], {
    env: releaseEnv({ SECRET_DB_POOLED: "projects/deploy-test/secrets/neon-pooled/versions/latest" }),
    scenario: basicScenario(),
  });
  requireNonZero(result, "segredo com latest", "INVALID_SECRET_REF");
  assertEqual(result.calls.length, 0, "referência inválida não pode chamar gcloud/docker/curl");
});

test("release bootstrap: tráfego vai para a candidata antes de abrir o ingress", () => {
  const env = releaseEnv({
    PHASE: "bootstrap",
    SECRET_SETUP_CODE: "projects/deploy-test/secrets/admin-setup/versions/4",
  });
  const result = runDeploy(["release"], { env, scenario: basicScenario() });
  requireZero(result, "release bootstrap");
  const trafficIndex = result.calls.findIndex((call) => call.kind === "traffic.update");
  const ingressIndex = result.calls.findIndex(
    (call) => call.kind === "run.services.update" && call.ingress === "all"
  );
  assert(trafficIndex >= 0, "bootstrap precisa mover o tráfego");
  assert(ingressIndex >= 0, "bootstrap precisa abrir o ingress");
  assert(trafficIndex < ingressIndex, "o tráfego deve ir para a candidata antes da abertura externa");
});

test("release bootstrap: falha no corte mantém o serviço interno", () => {
  const env = releaseEnv({
    PHASE: "bootstrap",
    SECRET_SETUP_CODE: "projects/deploy-test/secrets/admin-setup/versions/4",
  });
  const result = runDeploy(["release"], {
    env,
    scenario: basicScenario({ trafficExit: 1 }),
  });
  requireNonZero(result, "falha de tráfego no bootstrap", "TRAFFIC_FAILED");
  assertEqual(
    callsOf(result, "run.services.update").length,
    0,
    "falha no corte não pode abrir o ingress externo"
  );
});

test("release bootstrap: falha ao abrir o ingress deixa a candidata com tráfego e serviço interno", () => {
  const env = releaseEnv({
    PHASE: "bootstrap",
    SECRET_SETUP_CODE: "projects/deploy-test/secrets/admin-setup/versions/4",
  });
  const result = runDeploy(["release"], {
    env,
    scenario: basicScenario({ ingressExit: 1 }),
  });
  requireNonZero(result, "falha ao abrir o ingress", "INGRESS_FAILED");
  assertEqual(callsOf(result, "traffic.update").length, 1, "o corte ocorreu antes da abertura");
  assertEqual(callsOf(result, "run.services.update").length, 1, "a abertura foi tentada");
});

test("release: serviço ausente com Job existente falha antes de atualizar ou executar o Job", () => {
  const service = runDeploy(["release"], {
    env: releaseEnv(),
    scenario: basicScenario({ missingService: true }),
  });
  requireNonZero(service, "serviço ausente", "BOOTSTRAP_MISSING");
  assertEqual(callsOf(service, "run.deploy").length, 0, "não pode usar comando que cria serviço");
  assertEqual(callsOf(service, "run.describe").length, 1, "a ausência deve vir da leitura do serviço");
  assertEqual(callsOf(service, "jobs.deploy").length, 0, "serviço ausente não pode atualizar o Job");
  assertEqual(callsOf(service, "jobs.execute").length, 0, "serviço ausente não pode executar o Job");
  assertEqual(callsOf(service, "run.update").length, 0, "serviço ausente não pode publicar a candidata");
  assertEqual(callsOf(service, "traffic.update").length, 0, "serviço ausente não pode receber tráfego");

  const job = runDeploy(["release"], {
    env: releaseEnv(),
    scenario: basicScenario({ missingJob: true }),
  });
  requireNonZero(job, "Job ausente", "BOOTSTRAP_MISSING");
  assertEqual(callsOf(job, "jobs.deploy").length, 1, "o Job existente é consultado/atualizado antes da falha");
  assertEqual(callsOf(job, "jobs.execute").length, 0, "Job ausente não pode ser executado");
  assertEqual(callsOf(job, "run.update").length, 0, "Job ausente não pode publicar a candidata");
  assertEqual(callsOf(job, "traffic.update").length, 0, "Job ausente não pode mover tráfego");
});

test("release: serviço existente sem revisão em tráfego segue sem revisão anterior", () => {
  const result = runDeploy(["release"], {
    env: releaseEnv(),
    scenario: basicScenario({ previousRevision: "" }),
  });
  requireZero(result, "release com serviço sem revisão em tráfego");
  assertEqual(callsOf(result, "jobs.execute").length, 1, "a migração deve rodar");
  assertEqual(callsOf(result, "run.update").length, 1, "a candidata deve ser publicada");
  assertEqual(callsOf(result, "traffic.update").length, 1, "o corte deve acontecer");
  assert(/^PREVIOUS_REVISION=$/m.test(result.envFile()), "PREVIOUS_REVISION deve ficar vazio");
  assert(result.stderr.includes("sem revisão em tráfego"), "o caso distinto deve aparecer no log");
});

test("release: versão de segredo ausente no Job recebe diagnóstico próprio", () => {
  const result = runDeploy(["release"], {
    env: releaseEnv(),
    scenario: basicScenario({
      jobUpdateFailure:
        "ERROR: (gcloud.run.jobs.update) NOT_FOUND: Secret version [projects/deploy-test/secrets/neon-direct/versions/3] was not found.",
    }),
  });
  requireNonZero(result, "Job com versão de segredo ausente", "SECRET_VERSION_NOT_FOUND");
  assert(!result.stderr.includes("BOOTSTRAP_MISSING"), "versão ausente não pode ser tratada como bootstrap");
  assert(result.stderr.includes("versions/3"), "o diagnóstico deve preservar a referência da versão");
  assertEqual(callsOf(result, "jobs.execute").length, 0, "Job não pode ser executado");
  assertEqual(callsOf(result, "run.update").length, 0, "serviço não pode ser publicado");
  assertEqual(callsOf(result, "traffic.update").length, 0, "tráfego não pode mudar");
});

test("release: imagem ausente na publicação recebe diagnóstico de artefato", () => {
  const result = runDeploy(["release"], {
    env: releaseEnv(),
    scenario: basicScenario({
      serviceUpdateFailure: `ERROR: (gcloud.run.services.update) Image 'us-east1-docker.pkg.dev/deploy-test/repo/futebol-api@${DIGEST}' not found.`,
    }),
  });
  requireNonZero(result, "publicação com imagem ausente", "IMAGE_NOT_FOUND");
  assert(!result.stderr.includes("BOOTSTRAP_MISSING"), "artefato ausente não pode ser tratado como bootstrap");
  assert(result.stderr.includes(DIGEST), "o diagnóstico deve preservar o digest consultado");
  assertEqual(callsOf(result, "traffic.update").length, 0, "tráfego não pode mudar");
  assertEqual(callsOf(result, "run.deploy").length, 0, "não pode criar serviço");
});

test("release: NOT_FOUND genérico na atualização não vira falta de bootstrap", () => {
  const result = runDeploy(["release"], {
    env: releaseEnv(),
    scenario: basicScenario({
      serviceUpdateFailure: "ERROR: (gcloud.run.services.update) NOT_FOUND: Requested entity was not found.",
    }),
  });
  requireNonZero(result, "publicação com NOT_FOUND genérico", "RESOURCE_NOT_FOUND");
  assert(!result.stderr.includes("BOOTSTRAP_MISSING"), "NOT_FOUND genérico não autoriza afirmar bootstrap ausente");
  assert(result.stderr.includes("Requested entity was not found"), "o detalhe útil deve ser preservado");
  assertEqual(callsOf(result, "traffic.update").length, 0, "tráfego não pode mudar");
});

test("release: detalhe de falha não expõe o telefone operacional", () => {
  const result = runDeploy(["release"], {
    env: releaseEnv(),
    scenario: basicScenario({
      serviceUpdateFailure: "ERROR: (gcloud.run.services.update) invalid argument Seed__AdminPhone=11999999999.",
    }),
  });
  requireNonZero(result, "falha com telefone no detalhe", "DEPLOY_FAILED");
  assert(!result.stderr.includes("11999999999"), "o telefone não pode aparecer no diagnóstico");
  assert(result.stderr.includes("[redigido]"), "o valor redigido deve ficar explícito");
  assertEqual(callsOf(result, "traffic.update").length, 0, "tráfego não pode mudar");
});

test("release: matriz de segredos nas três fases", () => {
  const cases = [
    { phase: "bootstrap", setup: true, mercadoPago: false, expectSetup: true, expectMp: false },
    { phase: "remove-admin-setup", setup: true, mercadoPago: false, expectSetup: false, expectMp: false },
    { phase: "production", setup: true, mercadoPago: false, expectSetup: false, expectMp: false },
    { phase: "production", setup: false, mercadoPago: true, expectSetup: false, expectMp: true },
  ];
  for (const item of cases) {
    const env = releaseEnv({
      PHASE: item.phase,
      SECRET_SETUP_CODE: item.setup ? "projects/deploy-test/secrets/admin-setup/versions/4" : "",
      SECRET_MERCADOPAGO: item.mercadoPago ? "projects/deploy-test/secrets/mercadopago/versions/1" : "",
    });
    const result = runDeploy(["release"], { env, scenario: basicScenario() });
    requireZero(result, `release ${item.phase}`);
    const deploy = callsOf(result, "run.update")[0];
    const secrets = deploy.secrets ?? {};
    assertEqual(
      Object.hasOwn(secrets, "Seed__AdminSetupCode"),
      item.expectSetup,
      `fase ${item.phase}: presença de Seed__AdminSetupCode`
    );
    assertEqual(
      Object.hasOwn(secrets, "MercadoPago__CredentialsJson"),
      item.expectMp,
      `fase ${item.phase}: presença do bundle do Mercado Pago`
    );
    assertEqual(secrets["ConnectionStrings__Default"], cliSecret(env.SECRET_DB_POOLED), `fase ${item.phase}: Pooled`);
    assert(secrets["DataProtection__CertificateBase64"], `fase ${item.phase}: PFX`);
    assert(secrets["DataProtection__CertificatePassword"], `fase ${item.phase}: senha do PFX`);
    assert(Object.keys(secrets).length <= 5, `fase ${item.phase}: no máximo cinco segredos no serviço (o sexto é o do Job)`);
    for (const [key, value] of Object.entries(secrets)) {
      assert(
        /^[A-Za-z0-9_-]+:[0-9]+$/.test(String(value)),
        `fase ${item.phase}: ${key} deve usar <recurso>:<numero>`
      );
    }
    const job = callsOf(result, "jobs.deploy")[0];
    assertEqual(
      JSON.stringify(Object.keys(job.secrets ?? {}).sort()),
      JSON.stringify(["ConnectionStrings__Default"]),
      `fase ${item.phase}: Job só pode ter o segredo Direct`
    );
    assertEqual(job.secrets["ConnectionStrings__Default"], cliSecret(env.SECRET_DB_DIRECT), `fase ${item.phase}: Direct`);
  }
});

test("workflow: par VAPID opcional do Web Push chega ao release e parcial falha na conferência", () => {
  const jobEnv = deployJob().env ?? {};
  assert(
    /vars\.WEBPUSH_PUBLIC_KEY\b/.test(String(jobEnv.WEBPUSH_PUBLIC_KEY ?? "")),
    "env do job deve repassar vars.WEBPUSH_PUBLIC_KEY (chave pública, variável comum) ao release"
  );
  assert(
    /vars\.SECRET_WEBPUSH_PRIVATE\b/.test(String(jobEnv.SECRET_WEBPUSH_PRIVATE ?? "")),
    "env do job deve repassar vars.SECRET_WEBPUSH_PRIVATE (referência versionada, nunca o valor) ao release"
  );
  assert(
    /vars\.WEBPUSH_SUBJECT\b/.test(String(jobEnv.WEBPUSH_SUBJECT ?? "")),
    "env do job deve repassar vars.WEBPUSH_SUBJECT (variável comum não sensível) ao release"
  );
  const list = steps();
  const matrix = list.find(
    (step) =>
      runOf(step).includes("WEBPUSH_PUBLIC_KEY") &&
      runOf(step).includes("SECRET_WEBPUSH_PRIVATE") &&
      /missing/.test(runOf(step))
  );
  assert(matrix, "o passo de conferência da fase deve validar o par VAPID (ausente ou parcial)");
  assert(/exit\s+1/.test(runOf(matrix)), "a conferência deve falhar o run com configuração parcial do Web Push");
  assert(
    runOf(matrix).includes("WEBPUSH_CONFIG_INCOMPLETE"),
    "a conferência deve diagnosticar o par parcial com o marcador WEBPUSH_CONFIG_INCOMPLETE (o mesmo do script)"
  );
  assert(
    runOf(matrix).includes("WEBPUSH_SUBJECT") && runOf(matrix).includes("WEBPUSH_SUBJECT_MISSING"),
    "a conferência deve exigir WEBPUSH_SUBJECT quando o par existe, com o marcador WEBPUSH_SUBJECT_MISSING"
  );
  const matrixIndex = list.indexOf(matrix);
  const releaseIndex = findStepIndex(list, /deploy-api\.sh\s+release/);
  assert(
    matrixIndex >= 0 && matrixIndex < releaseIndex,
    "a conferência do par VAPID deve vir antes do release (antes de build, migração e promoção)"
  );
});

test("release Web Push: sem o par fica desativado explicitamente e sem segredos VAPID", () => {
  const result = runDeploy(["release"], { env: releaseEnv(), scenario: basicScenario() });
  requireZero(result, "release sem Web Push");
  const deploy = callsOf(result, "run.update")[0];
  assert(deploy, "a candidata deve ser publicada");
  assertEqual(
    Object.hasOwn(deploy.secrets ?? {}, "WebPush__PublicKey"),
    false,
    "sem o par, o serviço não recebe WebPush__PublicKey"
  );
  assertEqual(
    Object.hasOwn(deploy.secrets ?? {}, "WebPush__PrivateKey"),
    false,
    "sem o par, o serviço não recebe WebPush__PrivateKey"
  );
  const envVars = (deploy.envVars ?? []).join(",");
  assert(
    envVars.includes("WebPush__Mode=Disabled"),
    `sem o par, o serviço deve receber WebPush__Mode=Disabled explicitamente; recebido: ${envVars}`
  );
  assert(!envVars.includes("WebPush__Mode=Live"), "sem o par, o modo nunca pode ser Live");
  const job = callsOf(result, "jobs.deploy")[0];
  assertEqual(
    JSON.stringify(Object.keys(job.secrets ?? {}).sort()),
    JSON.stringify(["ConnectionStrings__Default"]),
    "o Job de migração nunca recebe segredos VAPID"
  );
  // Subject sozinho, sem o par, não habilita nada: segue Disabled e sem mapping.
  const subjectOnly = runDeploy(["release"], {
    env: releaseEnv({ WEBPUSH_SUBJECT: "mailto:alertas@exemplo.com" }),
    scenario: basicScenario(),
  });
  requireZero(subjectOnly, "release só com Subject e sem par VAPID");
  const subjectDeploy = callsOf(subjectOnly, "run.update")[0];
  const subjectEnvVars = (subjectDeploy.envVars ?? []).join(",");
  assert(subjectEnvVars.includes("WebPush__Mode=Disabled"), "Subject sem o par mantém WebPush__Mode=Disabled");
  assert(!subjectEnvVars.includes("WebPush__Subject="), "Subject sem o par não é mapeado ao serviço");
});

test("release Web Push: par parcial é erro antes de qualquer comando", () => {
  const partials = [
    { WEBPUSH_PUBLIC_KEY: VAPID_PUBLIC_KEY },
    { SECRET_WEBPUSH_PRIVATE: "projects/deploy-test/secrets/vapid-private/versions/1" },
  ];
  for (const overrides of partials) {
    const result = runDeploy(["release"], { env: releaseEnv(overrides), scenario: basicScenario() });
    requireNonZero(result, "Web Push com par parcial", "WEBPUSH_CONFIG_INCOMPLETE");
    assertEqual(result.calls.length, 0, "par parcial não pode chamar gcloud/docker/curl (falha antes do deploy)");
  }
});

test("release Web Push: par completo liga o modo Live com a pública em variável e só a privada em segredo", () => {
  const env = releaseEnv({
    WEBPUSH_PUBLIC_KEY: VAPID_PUBLIC_KEY,
    SECRET_WEBPUSH_PRIVATE: "projects/deploy-test/secrets/vapid-private/versions/1",
    WEBPUSH_SUBJECT: "mailto:alertas@exemplo.com",
  });
  const result = runDeploy(["release"], { env, scenario: basicScenario() });
  requireZero(result, "release com Web Push configurado");
  const deploy = callsOf(result, "run.update")[0];
  assert(deploy, "a candidata deve ser publicada");
  assertEqual(
    Object.hasOwn(deploy.secrets ?? {}, "WebPush__PublicKey"),
    false,
    "a chave pública não ocupa uma versão do Secret Manager"
  );
  assertEqual(
    deploy.secrets?.["WebPush__PrivateKey"],
    cliSecret(env.SECRET_WEBPUSH_PRIVATE),
    "WebPush__PrivateKey deve usar a referência versionada convertida (<recurso>:<numero>)"
  );
  const envVars = (deploy.envVars ?? []).join(",");
  assert(envVars.includes("WebPush__Mode=Live"), `com o par, o serviço deve receber WebPush__Mode=Live; recebido: ${envVars}`);
  assert(
    envVars.includes("WebPush__Subject=mailto:alertas@exemplo.com"),
    `com o par, o serviço deve receber WebPush__Subject a partir de WEBPUSH_SUBJECT; recebido: ${envVars}`
  );
  assert(envVars.includes(`WebPush__PublicKey=${VAPID_PUBLIC_KEY}`), `a chave pública vai como variável comum; recebido: ${envVars}`);
  assert(!envVars.includes("WebPush__Mode=Disabled"), "com o par, o modo nunca pode ser Disabled");
  const job = callsOf(result, "jobs.deploy")[0];
  assertEqual(
    JSON.stringify(Object.keys(job.secrets ?? {}).sort()),
    JSON.stringify(["ConnectionStrings__Default"]),
    "o Job de migração nunca recebe segredos VAPID"
  );

  const invalidCases = [
    [
      {
        WEBPUSH_PUBLIC_KEY: "projects/deploy-test/secrets/vapid-public/versions/2",
        SECRET_WEBPUSH_PRIVATE: "projects/deploy-test/secrets/vapid-private/versions/1",
      },
      "WEBPUSH_PUBLIC_KEY_INVALID",
    ],
    [
      {
        WEBPUSH_PUBLIC_KEY: VAPID_PUBLIC_KEY,
        SECRET_WEBPUSH_PRIVATE: "projects/outro-projeto/secrets/vapid-private/versions/1",
      },
      "INVALID_SECRET_PROJECT",
    ],
    [
      {
        WEBPUSH_PUBLIC_KEY: VAPID_PUBLIC_KEY,
        SECRET_WEBPUSH_PRIVATE: "vapid-private:1",
      },
      "INVALID_SECRET_REF",
    ],
    [
      {
        WEBPUSH_PUBLIC_KEY: VAPID_PUBLIC_KEY,
        SECRET_WEBPUSH_PRIVATE: "projects/deploy-test/secrets/vapid-private",
      },
      "INVALID_SECRET_REF",
    ],
  ];
  for (const [overrides, marker] of invalidCases) {
    const invalid = runDeploy(["release"], {
      env: releaseEnv({ WEBPUSH_SUBJECT: "mailto:alertas@exemplo.com", ...overrides }),
      scenario: basicScenario(),
    });
    requireNonZero(invalid, "referência VAPID inválida", marker);
    assertEqual(invalid.calls.length, 0, "referência VAPID inválida não pode chamar nenhum comando");
  }
});

test("release Web Push: Subject ausente ou inválido com o par falha antes de qualquer comando; HTTPS válido configura", () => {
  const pair = {
    WEBPUSH_PUBLIC_KEY: VAPID_PUBLIC_KEY,
    SECRET_WEBPUSH_PRIVATE: "projects/deploy-test/secrets/vapid-private/versions/1",
  };
  const missing = runDeploy(["release"], { env: releaseEnv({ ...pair }), scenario: basicScenario() });
  requireNonZero(missing, "Web Push com par e sem Subject", "WEBPUSH_SUBJECT_MISSING");
  assertEqual(missing.calls.length, 0, "Subject ausente não pode chamar gcloud/docker/curl");

  const invalidSubjects = [
    "mailto:alertas@exemplo.local",
    "mailto:alertas@local",
    "mailto:nao-eh-endereco",
    "http://exemplo.com/contato",
    "https://contato.exemplo.local/contato",
    "mailto:a@exemplo.com,mailto:b@exemplo.com",
    "mailto:alertas @exemplo.com",
  ];
  for (const subject of invalidSubjects) {
    const result = runDeploy(["release"], {
      env: releaseEnv({ ...pair, WEBPUSH_SUBJECT: subject }),
      scenario: basicScenario(),
    });
    requireNonZero(result, `Subject inválido ${subject}`, "WEBPUSH_SUBJECT_INVALID");
    assertEqual(result.calls.length, 0, `Subject inválido (${subject}) não pode chamar nenhum comando`);
  }

  const https = runDeploy(["release"], {
    env: releaseEnv({ ...pair, WEBPUSH_SUBJECT: "https://exemplo.com/contato-webpush" }),
    scenario: basicScenario(),
  });
  requireZero(https, "Web Push com Subject HTTPS válido");
  const httpsDeploy = callsOf(https, "run.update")[0];
  const httpsEnvVars = (httpsDeploy.envVars ?? []).join(",");
  assert(
    httpsEnvVars.includes("WebPush__Subject=https://exemplo.com/contato-webpush"),
    `Subject HTTPS deve ser mapeado a WebPush__Subject; recebido: ${httpsEnvVars}`
  );
  assert(httpsEnvVars.includes("WebPush__Mode=Live"), "Subject HTTPS válido mantém o modo Live");
});

test("release Web Push: fases cheias com o certificado em bundle usam cinco segredos no serviço e um no Job", () => {
  const pair = {
    SECRET_PFX_BUNDLE: "projects/deploy-test/secrets/pfx-bundle/versions/1",
    SECRET_PFX: "",
    SECRET_PFX_PASSWORD: "",
    WEBPUSH_PUBLIC_KEY: VAPID_PUBLIC_KEY,
    SECRET_WEBPUSH_PRIVATE: "projects/deploy-test/secrets/vapid-private/versions/1",
    WEBPUSH_SUBJECT: "mailto:alertas@exemplo.com",
  };
  const cases = [
    {
      label: "bootstrap com par VAPID (5 no serviço)",
      env: releaseEnv({
        PHASE: "bootstrap",
        SECRET_SETUP_CODE: "projects/deploy-test/secrets/admin-setup/versions/4",
        ...pair,
      }),
      expectKeys: [
        "ConnectionStrings__Default",
        "DataProtection__CertificateJson",
        "RegistrationSchedule__TriggerSecret",
        "Seed__AdminSetupCode",
        "WebPush__PrivateKey",
      ],
    },
    {
      label: "production com Mercado Pago e par VAPID (5 no serviço)",
      env: releaseEnv({
        PHASE: "production",
        SECRET_MERCADOPAGO: "projects/deploy-test/secrets/mercadopago/versions/1",
        ...pair,
      }),
      expectKeys: [
        "ConnectionStrings__Default",
        "DataProtection__CertificateJson",
        "MercadoPago__CredentialsJson",
        "RegistrationSchedule__TriggerSecret",
        "WebPush__PrivateKey",
      ],
    },
  ];
  for (const item of cases) {
    const result = runDeploy(["release"], { env: item.env, scenario: basicScenario() });
    requireZero(result, item.label);
    const deploy = callsOf(result, "run.update")[0];
    assertEqual(
      JSON.stringify(Object.keys(deploy.secrets ?? {}).sort()),
      JSON.stringify([...item.expectKeys].sort()),
      `${item.label}: exatamente os cinco segredos do serviço`
    );
    const envVars = (deploy.envVars ?? []).join(",");
    assert(envVars.includes("WebPush__Mode=Live"), `${item.label}: modo Live`);
    assert(envVars.includes("WebPush__Subject=mailto:alertas@exemplo.com"), `${item.label}: Subject mapeado`);
    const job = callsOf(result, "jobs.deploy")[0];
    assertEqual(
      JSON.stringify(Object.keys(job.secrets ?? {}).sort()),
      JSON.stringify(["ConnectionStrings__Default"]),
      `${item.label}: a Direct do Job é contada à parte e é o único segredo do Job`
    );
  }
});

test("release: acima da franquia de segredos falha antes de qualquer comando", () => {
  const result = runDeploy(["release"], {
    env: releaseEnv({
      SECRET_MERCADOPAGO: "projects/deploy-test/secrets/mercadopago/versions/1",
      WEBPUSH_PUBLIC_KEY: VAPID_PUBLIC_KEY,
      SECRET_WEBPUSH_PRIVATE: "projects/deploy-test/secrets/vapid-private/versions/1",
      WEBPUSH_SUBJECT: "mailto:alertas@exemplo.com",
    }),
    scenario: basicScenario(),
  });
  requireNonZero(result, "PFX em dois segredos + Mercado Pago + Web Push", "SECRET_MATRIX_EXCEEDED");
  assert(result.stderr.includes("SECRET_PFX_BUNDLE"), "a mensagem deve dizer como liberar a vaga");
  assertEqual(result.calls.length, 0, "acima da franquia nenhum comando pode rodar");
});

test("workflow: conferência da fase executada isolada reprova par parcial e Subject ausente e aceita par completo", () => {
  const list = steps();
  const matrix = list.find((step) => step.id === "secret-matrix");
  assert(matrix, "passo de conferência secret-matrix ausente no workflow");
  const script = runOf(matrix);
  const baseEnv = {
    PHASE: "production",
    GCP_PROJECT_ID: "deploy-test",
    GCP_REGION: "us-east1",
    CLOUD_SCHEDULER_JOB: "futebol-job",
    SECRET_SETUP_CODE: "",
    SECRET_DB_POOLED: "ref",
    SECRET_DB_DIRECT: "ref",
    SECRET_PFX: "ref",
    SECRET_PFX_PASSWORD: "ref",
    SECRET_SCHEDULER: "ref",
    SEED_ADMIN_PHONE: "11999999999",
    WEBPUSH_PUBLIC_KEY: "",
    SECRET_WEBPUSH_PRIVATE: "",
    WEBPUSH_SUBJECT: "",
  };
  const runMatrix = (overrides) => {
    const run = new TestRun();
    try {
      run.write("secret-matrix.sh", script);
      return spawnBash([`${run.dirRel}/secret-matrix.sh`], fakeEnv(run, {}, { ...baseEnv, ...overrides }));
    } finally {
      run.cleanup();
    }
  };
  const pairRefs = {
    WEBPUSH_PUBLIC_KEY: VAPID_PUBLIC_KEY,
    SECRET_WEBPUSH_PRIVATE: "projects/deploy-test/secrets/vapid-private/versions/1",
  };
  const noPair = runMatrix({});
  assertEqual(noPair.status, 0, `sem o par, a conferência deve passar (Disabled): ${noPair.stdout} ${noPair.stderr}`);
  const complete = runMatrix({ ...pairRefs, WEBPUSH_SUBJECT: "mailto:alertas@exemplo.com" });
  assertEqual(complete.status, 0, `par completo com Subject deve passar na conferência: ${complete.stdout} ${complete.stderr}`);
  const bundle = runMatrix({ SECRET_PFX_BUNDLE: "ref", SECRET_PFX: "", SECRET_PFX_PASSWORD: "" });
  assertEqual(bundle.status, 0, `certificado em bundle dispensa PFX e senha separados: ${bundle.stdout} ${bundle.stderr}`);
  const noCertificate = runMatrix({ SECRET_PFX: "", SECRET_PFX_PASSWORD: "" });
  assert(noCertificate.status !== 0, "sem nenhum certificado a conferência deve reprovar");
  const partial = runMatrix({ WEBPUSH_PUBLIC_KEY: pairRefs.WEBPUSH_PUBLIC_KEY });
  assert(partial.status !== 0, "par parcial deve reprovar na conferência isolada");
  assert(
    (partial.stdout + partial.stderr).includes("WEBPUSH_CONFIG_INCOMPLETE"),
    "a conferência isolada deve emitir WEBPUSH_CONFIG_INCOMPLETE"
  );
  const noSubject = runMatrix({ ...pairRefs });
  assert(noSubject.status !== 0, "par completo sem Subject deve reprovar na conferência isolada");
  assert(
    (noSubject.stdout + noSubject.stderr).includes("WEBPUSH_SUBJECT_MISSING"),
    "a conferência isolada deve emitir WEBPUSH_SUBJECT_MISSING"
  );
});

test("release: fase inválida não executa nenhum comando", () => {
  const result = runDeploy(["release"], {
    env: releaseEnv({ PHASE: "producao" }),
    scenario: basicScenario(),
  });
  requireNonZero(result, "fase inválida", "INVALID_PHASE");
  assertEqual(result.calls.length, 0, "fase inválida não pode chamar gcloud/docker/curl");
});

test("preflight: quota de imagem bloqueia antes do build", () => {
  const env = {
    ARTIFACT_REPOSITORY_BYTES: "400000000",
    IMAGE_COMPRESSED_BYTES: "150000000",
    PENDING_CLEANUP_BYTES: "0",
    STORAGE_LIMIT_BYTES: "500000000",
  };
  const result = runDeploy(["preflight"], { env, scenario: {} });
  requireNonZero(result, "preflight sem margem", "IMAGE_QUOTA_EXCEEDED");
  for (const kind of ["builds.submit", "docker.build", "docker.buildx", "docker.push"]) {
    assertEqual(callsOf(result, kind).length, 0, "preflight bloqueado não pode construir ou enviar");
  }
});

test("preflight: margem disponível libera o build", () => {
  const env = {
    ARTIFACT_REPOSITORY_BYTES: "200000000",
    IMAGE_COMPRESSED_BYTES: "150000000",
    PENDING_CLEANUP_BYTES: "0",
    STORAGE_LIMIT_BYTES: "500000000",
  };
  const result = runDeploy(["preflight"], { env, scenario: {} });
  requireZero(result, "preflight com margem");
});

const pruneDigest = (c) => `sha256:${c.repeat(64)}`;
const PRUNE_ENV = { PROJECT_ID: "proj", REGION: "us-east1", SERVICE_NAME: "api", IMAGE_URI: "reg/proj/repo/api" };
const deletedImages = (result) => callsOf(result, "images.delete").map((call) => call.reference);

test("prune: mantém a imagem em tráfego e a mais recente além dela", () => {
  // Da mais nova para a mais antiga; a "c" está em tráfego (houve rollback).
  const result = runDeploy(["prune"], {
    env: PRUNE_ENV,
    scenario: { images: ["a", "b", "c", "d"].map(pruneDigest), servingDigest: pruneDigest("c") },
  });
  requireZero(result, "prune");
  assertEqual(
    deletedImages(result).join(","),
    ["b", "d"].map((c) => `reg/proj/repo/api@${pruneDigest(c)}`).join(","),
    "só as antigas fora de uso podem ser apagadas"
  );
});

test("prune: com duas imagens ou sem achar a que está em tráfego, não apaga nada", () => {
  for (const scenario of [
    { images: ["a", "b"].map(pruneDigest), servingDigest: pruneDigest("a") },
    { images: ["a", "b", "c"].map(pruneDigest), servingDigest: pruneDigest("e") },
    { images: ["a", "b", "c"].map(pruneDigest), servingDigest: "" },
  ]) {
    const result = runDeploy(["prune"], { env: PRUNE_ENV, scenario });
    requireZero(result, "prune sem exclusão");
    assertEqual(deletedImages(result).length, 0, "nada pode ser apagado");
  }
});

test("prune: sem permissão de apagar, avisa e não derruba o deploy", () => {
  const result = runDeploy(["prune"], {
    env: PRUNE_ENV,
    scenario: { images: ["a", "b", "c"].map(pruneDigest), servingDigest: pruneDigest("a"), imageDeleteExit: 1 },
  });
  requireZero(result, "prune sem permissão");
  assert(result.stderr.includes("repoAdmin"), "o aviso deve dizer qual papel falta");
});

test("workflow: limpeza de imagens antes da medição e depois do corte", () => {
  const list = steps();
  const prunes = list.flatMap((s, i) => (/deploy-api\.sh\s+prune/.test(String(s.run ?? "")) ? [i] : []));
  assertEqual(prunes.length, 2, "a limpeza roda duas vezes");
  assert(prunes[0] < findStepIndex(list, /repository_bytes=/), "a primeira vem antes da medição");
  assert(prunes[1] > findStepIndex(list, /release\s+cutover/), "a segunda vem depois do corte");
});

test("build: reusa o digest do mesmo SHA sem reconstruir", () => {
  const result = runDeploy(["build"], {
    env: buildEnv(),
    scenario: { existingDigest: DIGEST, digest: DIGEST },
  });
  requireZero(result, "build com digest existente");
  assert(result.stdout.includes(DIGEST), "build deve devolver o digest reutilizado");
  for (const kind of ["docker.build", "docker.buildx", "builds.submit", "docker.push", "skopeo.copy", "gh.api"]) {
    assertEqual(callsOf(result, kind).length, 0, `reuso não pode executar ${kind}`);
  }
});

test("build: reuso não reserva imagem nova com quota esgotada", () => {
  const result = runDeploy(["build"], {
    env: buildEnv({ ARTIFACT_REPOSITORY_BYTES: "600000000" }),
    scenario: { existingDigest: DIGEST, digest: DIGEST },
  });
  requireZero(result, "reuso com quota esgotada");
  assert(result.stdout.includes(DIGEST), "reuso deve devolver o digest publicado");
  for (const kind of ["docker.build", "docker.buildx", "docker.push", "builds.submit", "skopeo.copy", "gh.api"]) {
    assertEqual(callsOf(result, kind).length, 0, `reuso com quota esgotada não pode executar ${kind}`);
  }
});

test("build: exporta OCI local, mede e publica o mesmo artefato linux/amd64", () => {
  const result = runDeploy(["build"], {
    env: buildEnv(),
    scenario: { digest: DIGEST, imageArchiveBytes: 120000000 },
  });
  requireZero(result, "build novo");
  const builds = result.calls.filter((call) => ["docker.build", "docker.buildx", "builds.submit"].includes(call.kind));
  assertEqual(builds.length, 1, "deve existir um único build; o mesmo OCI é publicado");
  assertEqual(builds[0].platform, "linux/amd64", "build precisa usar --platform linux/amd64");
  assertEqual(Boolean(builds[0].push), false, "o build não pode enviar antes da medição");
  assert(String(builds[0].output ?? "").includes("type=oci"), "build precisa exportar OCI local");
  assert(String(builds[0].dest ?? "").length > 0, "a exportação precisa apontar o arquivo OCI");
  const tags = builds.flatMap((call) => call.tags ?? []);
  assert(tags.some((tag) => tag.includes(COMMIT.slice(0, 12))), "tag deve conter o SHA do commit");
  assert(!tags.some((tag) => tag.endsWith(":latest")), "build não pode publicar :latest");
  assert(result.stdout.includes(DIGEST), "build deve devolver o digest");
  const copies = callsOf(result, "skopeo.copy");
  assertEqual(copies.length, 1, "o OCI medido precisa ser publicado uma única vez");
  assertEqual(copies[0].preserveDigests, true, "a cópia precisa preservar os digests");
  assert(String(copies[0].source ?? "").startsWith("oci-archive:"), "a origem da cópia é o arquivo OCI medido");
  assert(String(copies[0].destination ?? "").includes(COMMIT.slice(0, 12)), "a cópia precisa publicar a tag do SHA");
  assertEqual(callsOf(result, "docker.push").length, 0, "não pode usar docker push");
  assertEqual(callsOf(result, "builds.submit").length, 0, "não pode usar gcloud builds submit");
});

test("build: NOT_FOUND explícito na sondagem também segue para o build", () => {
  const result = runDeploy(["build"], {
    env: buildEnv(),
    scenario: {
      digest: DIGEST,
      imageArchiveBytes: 120000000,
      artifactsMissingStderr: "ERROR: (gcloud.artifacts.docker.images.describe) NOT_FOUND: image not found",
    },
  });
  requireZero(result, "build com NOT_FOUND explícito");
  assertEqual(callsOf(result, "skopeo.copy").length, 1, "tag ausente precisa seguir para o build e a publicação");
});

test("build: falha de acesso na sondagem bloqueia o build", () => {
  const result = runDeploy(["build"], {
    env: buildEnv(),
    scenario: {
      digest: DIGEST,
      artifactsMissingStderr: "ERROR: (gcloud.artifacts.docker.images.describe) PERMISSION_DENIED: Permission denied",
    },
  });
  requireNonZero(result, "sondagem sem permissão", "REGISTRY_ACCESS_FAILED");
  assertEqual(callsOf(result, "skopeo.copy").length, 0, "falha de acesso não pode publicar imagem");
});

test("build: revalida a main dentro do build, depois da exportação e antes do upload", () => {
  const result = runDeploy(["build"], {
    env: buildEnv(),
    scenario: { digest: DIGEST, imageArchiveBytes: 120000000, mainSha: COMMIT },
  });
  requireZero(result, "build com main revalidada");
  const kinds = result.calls.map((call) => call.kind);
  const buildIndex = kinds.indexOf("docker.buildx");
  const guardIndex = kinds.indexOf("gh.api");
  const copyIndex = kinds.indexOf("skopeo.copy");
  assert(buildIndex >= 0, `exportação do OCI ausente: ${kinds.join(", ")}`);
  assert(guardIndex >= 0, `consulta da main ausente: ${kinds.join(", ")}`);
  assert(copyIndex >= 0, `cópia do OCI ausente: ${kinds.join(", ")}`);
  assert(buildIndex < guardIndex, "a consulta da main deve acontecer depois da exportação do OCI");
  assert(guardIndex < copyIndex, "a consulta da main deve acontecer imediatamente antes do upload");
  assertEqual(callsOf(result, "gh.api").length, 1, "o build deve consultar a main uma única vez");
  assertEqual(callsOf(result, "skopeo.copy").length, 1, "o OCI medido é publicado uma única vez");
  assert(
    String(callsOf(result, "gh.api")[0].endpoint ?? "").includes("commits/main"),
    "a consulta precisa ser do topo da main"
  );
  assert(result.stderr.includes("Main revalidada antes do upload"), "o log deve registrar a revalidação");
});

test("build: main avança durante a exportação e o upload é bloqueado", () => {
  const result = runDeploy(["build"], {
    env: buildEnv(),
    scenario: {
      digest: DIGEST,
      imageArchiveBytes: 120000000,
      advanceMainDuringBuild: true,
      advancedMainSha: OTHER_COMMIT,
    },
  });
  requireNonZero(result, "build com main avançando durante a exportação", "STALE_RUN_PRE_PUSH");
  assertEqual(callsOf(result, "skopeo.copy").length, 0, "o OCI não pode ser enviado depois de a main avançar");
  assert(result.stderr.includes(OTHER_COMMIT), "o diagnóstico precisa citar a nova cabeça da main");
});

test("build: falha ao reler a main bloqueia o upload do OCI medido", () => {
  const result = runDeploy(["build"], {
    env: buildEnv(),
    scenario: {
      digest: DIGEST,
      imageArchiveBytes: 120000000,
      ghExit: 7,
      ghError: "HTTP 502: Bad Gateway",
    },
  });
  requireNonZero(result, "build sem consulta concluída da main", "MAIN_CHECK_FAILED");
  assertEqual(callsOf(result, "docker.buildx").length, 1, "a exportação já tinha acontecido");
  assertEqual(callsOf(result, "skopeo.copy").length, 0, "falha da consulta não pode publicar o OCI");
  assert(result.stderr.includes("HTTP 502"), "o diagnóstico deve preservar a falha do gh");
});

test("build: imagem acima do limite falha antes de qualquer push", () => {
  const result = runDeploy(["build"], {
    env: buildEnv({ ARTIFACT_REPOSITORY_BYTES: "450000000" }),
    scenario: { digest: DIGEST, imageArchiveBytes: 120000000 },
  });
  requireNonZero(result, "imagem acima do limite", "IMAGE_QUOTA_EXCEEDED");
  for (const kind of ["skopeo.copy", "docker.push", "builds.submit"]) {
    assertEqual(callsOf(result, kind).length, 0, `imagem acima do limite não pode executar ${kind}`);
  }
});

test("build: sem medição e limite falha fechado sem push", () => {
  const result = runDeploy(["build"], {
    env: {
      PROJECT_ID: "deploy-test",
      REGION: "us-east1",
      IMAGE_URI: "us-east1-docker.pkg.dev/deploy-test/repo/futebol-api",
      COMMIT_SHA: COMMIT,
      IMAGE_TAG: `sha-${COMMIT.slice(0, 12)}`,
    },
    scenario: { digest: DIGEST, imageArchiveBytes: 120000000 },
  });
  requireNonZero(result, "build sem medição e limite", "CONFIG_MISSING");
  for (const kind of ["docker.build", "docker.buildx", "skopeo.copy", "docker.push", "builds.submit"]) {
    assertEqual(callsOf(result, kind).length, 0, `build sem quota não pode executar ${kind}`);
  }
});

test("smoke: Cloud Run aceita cold start e exige estado Healthy", () => {
  const scenario = JSON.parse(readFileSync(join(FIXTURES, "scenarios", "smoke-cold-start.json"), "utf8"));
  const env = {
    CLOUD_RUN_URL: "https://api.example",
    VERCEL_PRODUCTION_URL: "https://app.example",
    SMOKE_RETRIES: "3",
  };
  const result = runDeploy(["smoke", "cloud-run"], { env, scenario });
  requireZero(result, "smoke Cloud Run com cold start");
  const http = callsOf(result, "http");
  const statuses = http.flatMap((call) => call.attempts ?? [call.status]);
  assert(statuses.length >= 2, "cold start precisa de pelo menos duas tentativas");
  assertEqual(statuses[0], 503, "primeira tentativa deveria ser 503");
  assertEqual(statuses[statuses.length - 1], 200, "última tentativa deveria ser 200");
});

test("smoke: erro de prontidão do Cloud Run identifica o destino", () => {
  const result = runDeploy(["smoke", "cloud-run"], {
    env: { CLOUD_RUN_URL: "https://api.example", SMOKE_RETRIES: "2" },
    scenario: { http: { "https://api.example/health/ready": [{ status: 500, body: "erro" }] } },
  });
  requireNonZero(result, "smoke Cloud Run com 500", "CLOUD_RUN_SMOKE_FAILED");
});

test("smoke: corpo 200 Unhealthy não é aceito", () => {
  const result = runDeploy(["smoke", "cloud-run"], {
    env: { CLOUD_RUN_URL: "https://api.example", SMOKE_RETRIES: "1" },
    scenario: { http: { "https://api.example/health/ready": [{ status: 200, body: "Unhealthy\n" }] } },
  });
  requireNonZero(result, "smoke com corpo Unhealthy", "CLOUD_RUN_SMOKE_FAILED");
});

test("smoke: falha isolada da Vercel identifica o rewrite", () => {
  const scenario = JSON.parse(readFileSync(join(FIXTURES, "scenarios", "vercel-rewrite-error.json"), "utf8"));
  const result = runDeploy(["smoke", "vercel"], {
    env: { VERCEL_PRODUCTION_URL: "https://app.example", SMOKE_RETRIES: "2" },
    scenario,
  });
  requireNonZero(result, "smoke Vercel com rewrite quebrado", "VERCEL_SMOKE_FAILED");
  const http = callsOf(result, "http");
  assert(http.length > 0, "smoke da Vercel precisa chamar a URL de produção");
  assert(http.every((call) => call.url.startsWith("https://app.example")), "smoke da Vercel não pode bater no Cloud Run");
});

test("smoke: Vercel saudável conclui depois do Cloud Run", () => {
  const scenario = JSON.parse(readFileSync(join(FIXTURES, "scenarios", "smoke-cold-start.json"), "utf8"));
  const result = runDeploy(["smoke", "vercel"], {
    env: { VERCEL_PRODUCTION_URL: "https://app.example", SMOKE_RETRIES: "3" },
    scenario,
  });
  requireZero(result, "smoke Vercel saudável");
  assert(callsOf(result, "http").every((call) => call.url.startsWith("https://app.example")), "destino isolado");
});

test("summary: registra revisão anterior, candidata, digest e destinos", () => {
  const env = {
    PREVIOUS_REVISION: "futebol-api-00001-anterior",
    CANDIDATE_REVISION: "futebol-api-00002-candidata",
    IMAGE_DIGEST: DIGEST,
    CLOUD_RUN_URL: "https://api.example",
    VERCEL_PRODUCTION_URL: "https://app.example",
    CLOUD_RUN_SMOKE_RESULT: "success",
    VERCEL_SMOKE_RESULT: "failure",
  };
  const result = runDeploy(["summary"], { env, scenario: {} });
  requireZero(result, "summary com falha da Vercel");
  const text = [result.stdout, result.summary(), result.outputFile()].join("\n");
  includesAll(text, ["anterior", "candidata", DIGEST, "Cloud Run", "Vercel", "incompleta"], "resumo");
});

test("summary: falha aponta para a seção 0.5.2 do rollback", () => {
  const env = {
    PREVIOUS_REVISION: "futebol-api-00001-anterior",
    CANDIDATE_REVISION: "futebol-api-00002-candidata",
    IMAGE_DIGEST: DIGEST,
    CLOUD_RUN_URL: "https://api.example",
    VERCEL_PRODUCTION_URL: "https://app.example",
    CLOUD_RUN_SMOKE_RESULT: "success",
    VERCEL_SMOKE_RESULT: "failure",
  };
  const result = runDeploy(["summary"], { env, scenario: {} });
  requireZero(result, "summary com falha");
  const text = [result.stdout, result.summary()].join("\n");
  assert(text.includes("0.5.2"), "o resumo precisa apontar para a seção 0.5.2");
  assert(!/seção 0\.2/.test(text), "o resumo não pode apontar rollback para a seção 0.2");
});

test("script: release atualiza recursos existentes e recusa bootstrap ausente", () => {
  const text = requireScript();
  includesAll(
    text,
    ["gcloud run jobs update", "gcloud run services update", "BOOTSTRAP_MISSING"],
    "release de recursos existentes"
  );
  assert(!/gcloud run deploy/.test(text), "o CI não pode usar comando que cria o serviço implicitamente");
});

test("summary: dois destinos saudáveis não marca publicação incompleta", () => {
  const env = {
    PREVIOUS_REVISION: "futebol-api-00001-anterior",
    CANDIDATE_REVISION: "futebol-api-00002-candidata",
    IMAGE_DIGEST: DIGEST,
    CLOUD_RUN_URL: "https://api.example",
    VERCEL_PRODUCTION_URL: "https://app.example",
    CLOUD_RUN_SMOKE_RESULT: "success",
    VERCEL_SMOKE_RESULT: "success",
  };
  const result = runDeploy(["summary"], { env, scenario: {} });
  requireZero(result, "summary saudável");
  const text = [result.stdout, result.summary()].join("\n");
  assert(!/incompleta/i.test(text), "resumo não pode marcar incompleta quando os dois smokes passam");
});

// ---------------------------------------------------------------------------
// Runner
// ---------------------------------------------------------------------------

const selected = tests.filter((item) => {
  if (SELF_ONLY && !item.self) return false;
  if (FILTER && !item.name.toLowerCase().includes(FILTER.toLowerCase())) return false;
  return true;
});

if (LIST_ONLY) {
  for (const item of selected) console.log(`${item.self ? "self" : "contract"}  ${item.name}`);
  process.exit(0);
}

console.log(`deploy harness — ${rel(ROOT) || "."}`);
console.log(`workflow: ${rel(WORKFLOW)}${existsSync(WORKFLOW) ? "" : " (ausente)"}`);
console.log(`script:    ${rel(SCRIPT)}${existsSync(SCRIPT) ? "" : " (ausente)"}`);
if (!SELF_ONLY) {
  console.log("Aviso: falhas de contrato são esperadas até 5.2–5.4; use --self-test para validar o harness.");
}
console.log("");

let passed = 0;
let failed = 0;
const failures = [];
for (const item of selected) {
  const started = Date.now();
  try {
    await item.fn();
    passed++;
    console.log(`PASS ${item.name} (${Date.now() - started}ms)`);
  } catch (error) {
    failed++;
    failures.push({ name: item.name, error });
    console.log(`FAIL ${item.name} (${Date.now() - started}ms)`);
    const message = String(error?.message ?? error);
    for (const line of message.split("\n")) console.log(`     ${line}`);
    if (error?.hint) console.log(`     dica: ${error.hint}`);
  }
}

console.log("");
console.log(`Resumo: ${passed} passaram, ${failed} falharam, ${selected.length} selecionados.`);
if (failures.length) {
  console.log("Falhas:");
  for (const item of failures) console.log(`- ${item.name}`);
}
process.exit(failed === 0 ? 0 : 1);
