import { spawn, execFile, execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const webDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repoDir = resolve(webDir, '..', '..');
const phase = process.env.FA_INTEGRATION_PHASE;
const isWindows = process.platform === 'win32';
const signalExitCode = (signal) => (signal === 'SIGTERM' ? 143 : 130);
const delay = (ms) => new Promise((resolveDelay) => setTimeout(resolveDelay, ms));

// Orçamento único de encerramento compartilhado pelo pai e pelo filho. O filho nunca
// passa de SHUTDOWN_BUDGET_MS no cleanup; o pai aguarda esse total + SHUTDOWN_GRACE_MS
// antes de forçar o grupo da fase. Os filhos são parados em paralelo: no pior caso real
// do Windows são 3 taskkill de até 5s (em paralelo) + 1s de espera, e no POSIX são 5s de
// TERM + 1s de KILL; depois entram a janela do Docker (5s para achar o contêiner), o
// docker stop (15s) e um docker kill curto (2s) caso o stop não confirme. Nos dois sistemas
// o pior caso é 28s, coberto pelos 30s; a força do pai cabe nos 6s. Sinal repetido durante
// a limpeza é ignorado: não abrevia o orçamento nem o cleanup.
const SHUTDOWN_BUDGET_MS = 30_000;
const SHUTDOWN_GRACE_MS = 5_000;
const PHASE_WAIT_MS = SHUTDOWN_BUDGET_MS + SHUTDOWN_GRACE_MS;
const FORCE_KILL_BUDGET_MS = 6_000;
const CHILD_TERM_GRACE_MS = 5_000;
const CHILD_KILL_WAIT_MS = 1_000;
const TASKKILL_TIMEOUT_MS = 5_000;
const TASKKILL_WAIT_MS = 1_000;
const DOCKER_RESOLVE_MAX_MS = 5_000;
const DOCKER_INSPECT_TIMEOUT_MS = 2_000;
const DOCKER_STOP_TIMEOUT_MS = 15_000;
const DOCKER_KILL_TIMEOUT_MS = 2_000;

const hasExited = (child) => child.exitCode !== null || child.signalCode !== null;
const remaining = (deadline) => Math.max(0, deadline - Date.now());
const boundedTimeout = (deadline, capMs) => Math.max(1, Math.min(capMs, remaining(deadline)));

/** execFile assíncrono com timeout limitado pelo prazo global do cleanup. */
function runBounded(command, args, deadline, capMs) {
  return new Promise((resolveRun) => {
    try {
      execFile(
        command,
        args,
        { encoding: 'utf8', timeout: boundedTimeout(deadline, capMs), windowsHide: true },
        (error, stdout) => resolveRun({ ok: !error, stdout: stdout ?? '' }),
      );
    } catch {
      resolveRun({ ok: false, stdout: '' });
    }
  });
}

function waitForExit(child, timeoutMs) {
  if (!child || hasExited(child)) return Promise.resolve(true);
  return new Promise((ok) => {
    const onExit = () => {
      clearTimeout(timer);
      ok(true);
    };
    const timer = setTimeout(() => {
      child.off('exit', onExit);
      ok(hasExited(child));
    }, timeoutMs);
    timer.unref();
    child.once('exit', onExit);
  });
}

/** Espera o grupo POSIX inteiro sumir; o líder pode sair antes dos netos. */
async function waitForGroupExit(pid, timeoutMs) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    try {
      process.kill(-pid, 0);
    } catch {
      return;
    }
    await delay(100);
  }
}

/**
 * Encerramento limitado de um filho iniciado por este runner. No Windows o taskkill /T preserva
 * o fluxo já usado; no POSIX cada filho é líder do próprio grupo, então o sinal alcança também
 * os processos netos (API, web, navegadores do Playwright) antes do SIGKILL.
 */
async function stopProcessTree(child, deadline) {
  if (!child?.pid) return;
  if (isWindows) {
    if (!hasExited(child)) {
      await runBounded('taskkill', ['/PID', String(child.pid), '/T', '/F'], deadline, TASKKILL_TIMEOUT_MS);
    }
    await waitForExit(child, boundedTimeout(deadline, TASKKILL_WAIT_MS));
    return;
  }
  try {
    process.kill(-child.pid, 'SIGTERM');
  } catch {
    // Ainda sem grupo próprio (janela logo após o spawn): encerra ao menos o líder.
    try { child.kill('SIGTERM'); } catch { /* já saiu */ }
  }
  await waitForGroupExit(child.pid, boundedTimeout(deadline, CHILD_TERM_GRACE_MS));
  try {
    process.kill(-child.pid, 'SIGKILL');
  } catch {
    try { child.kill('SIGKILL'); } catch { /* já saiu */ }
  }
  await waitForExit(child, boundedTimeout(deadline, CHILD_KILL_WAIT_MS));
}

// O comando canônico abre uma fase normal (sem recuperação) e, quando não há filtro de testes,
// uma segunda fase com banco/processos novos e os cenários marcados @recovery-active.
// A fase filha recebe FA_INTEGRATION_PHASE e não repete esta orquestração (proteção contra recursão).
if (!phase) {
  const scriptPath = fileURLToPath(import.meta.url);
  const userArgs = process.argv.slice(2);
  const grepArg = (() => {
    for (let i = 0; i < userArgs.length; i += 1) {
      if ((userArgs[i] === '--grep' || userArgs[i] === '-g') && i + 1 < userArgs.length) return userArgs[i + 1];
      if (userArgs[i].startsWith('--grep=')) return userArgs[i].slice('--grep='.length);
    }
    return null;
  })();
  // Um --grep voltado à recuperação executa só a fase isolada; os demais preservam o filtro normal.
  const recoverySpecific = grepArg !== null
    && /@recovery-active|AUTH-EXPERIENCE-07|INT-ACCESS-08|INT-ACCESS-09|recupera|recovery/i.test(grepArg);
  const hasGrepInvert = userArgs.some((arg) => arg === '--grep-invert' || arg.startsWith('--grep-invert='));
  let activePhase = null;
  let interrupted = null;
  const interrupt = (signal) => {
    // Sinal repetido não encurta a limpeza: o handler fica registrado e só o primeiro age.
    if (interrupted) return;
    interrupted = signal;
    const child = activePhase; // captura o filho antes de qualquer await
    (async () => {
      if (!child) return;
      // No Windows o Ctrl+C do console também chega ao filho; no POSIX ele está em outro grupo
      // e recebe o sinal encaminhado daqui. Em ambos os casos, espera a limpeza do filho antes
      // de forçar, usando o mesmo orçamento total definido no topo do arquivo.
      if (!isWindows && child.pid) {
        try {
          process.kill(-child.pid, signal);
        } catch { /* já saiu */ }
      }
      const exited = await waitForExit(child, PHASE_WAIT_MS);
      if (!exited) await stopProcessTree(child, Date.now() + FORCE_KILL_BUDGET_MS);
    })().catch((error) => {
      process.stderr.write(`[integration] falha ao interromper a fase: ${error.stack ?? error}\n`);
    }).finally(() => process.exit(signalExitCode(signal)));
  };
  // on (não once): um segundo SIGINT/SIGTERM durante a limpeza não deve cair no
  // comportamento padrão do Node e abreviar o cleanup.
  process.on('SIGINT', () => interrupt('SIGINT'));
  process.on('SIGTERM', () => interrupt('SIGTERM'));
  const runPhase = (name, args) => new Promise((ok, fail) => {
    if (interrupted) {
      fail(new Error('Execução interrompida: a fase não foi iniciada.'));
      return;
    }
    const child = spawn(process.execPath, [scriptPath, ...args], {
      cwd: process.cwd(),
      env: { ...process.env, FA_INTEGRATION_PHASE: name },
      stdio: 'inherit',
      detached: !isWindows,
    });
    activePhase = child;
    child.once('error', (error) => {
      if (activePhase === child) activePhase = null;
      fail(error);
    });
    child.once('exit', (code) => {
      if (activePhase === child) activePhase = null;
      ok(code ?? 1);
    });
  });
  try {
    let code = await runPhase(recoverySpecific ? 'recovery' : 'normal', userArgs);
    if (interrupted) process.exit(signalExitCode(interrupted));
    if (!recoverySpecific && grepArg === null && !hasGrepInvert && code === 0) {
      const recoveryArgs = userArgs.length ? [...userArgs, '--pass-with-no-tests'] : userArgs;
      code = await runPhase('recovery', recoveryArgs);
      if (interrupted) process.exit(signalExitCode(interrupted));
    }
    process.exit(code);
  } catch (error) {
    if (!interrupted) process.stderr.write(`${error.stack ?? error}\n`);
    process.exit(interrupted ? signalExitCode(interrupted) : 1);
  }
}

const recoveryPhase = phase === 'recovery';
const tempRoot = realpathSync(tmpdir());
const runDir = mkdtempSync(join(tempRoot, 'fa-integration-'));
const nextBin = join(webDir, 'node_modules', 'next', 'dist', 'bin', 'next');
const playwrightBin = join(webDir, 'node_modules', '@playwright', 'test', 'cli.js');
const apiProject = 'apps/api/src/FutebolAtemporal.Api/FutebolAtemporal.Api.csproj';
const dockerName = `fa-integration-${process.pid}-${randomBytes(4).toString('hex')}`;
const children = [];
let dockerContainerId;
let dockerCidFile;
let interrupted = null;

function freePort() {
  return new Promise((ok, fail) => {
    const server = createServer();
    server.once('error', fail);
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      server.close(() => ok(port));
    });
  });
}

function start(command, args, options, label) {
  // A limpeza pode ter começado enquanto a fase aguardava API/web; não inicie outro
  // processo depois do sinal, ou ele ficaria fora do cleanup já executado.
  if (interrupted) throw new Error(`Execução interrompida: ${label} não foi iniciado.`);
  const child = spawn(command, args, { ...options, detached: !isWindows, stdio: ['ignore', 'pipe', 'pipe'] });
  let recent = '';
  for (const stream of [child.stdout, child.stderr]) {
    stream.on('data', (chunk) => {
      const part = chunk.toString();
      recent = (recent + part).slice(-6000);
      process.stdout.write(`[${label}] ${part}`);
    });
  }
  children.push(child);
  return { child, recent: () => recent };
}

async function ready(url, processInfo, label, timeoutMs = 180_000) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    const exit = processInfo.child.exitCode ?? processInfo.child.signalCode;
    if (exit !== null) {
      throw new Error(`${label} encerrou com ${exit}.\n${processInfo.recent()}`);
    }
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(3000) });
      if (response.ok) return;
    } catch { /* processo ainda iniciando */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`${label} não ficou pronto em ${timeoutMs / 1000}s.\n${processInfo.recent()}`);
}

function localDotnet10() {
  // Não inicie nem o probe de versão se a fase já foi interrompida.
  if (interrupted) return false;
  try {
    return execFileSync('dotnet', ['--version'], { encoding: 'utf8', timeout: 5000 }).trim().startsWith('10.');
  } catch { return false; }
}

/**
 * Ambiente da API sintético e explícito: nenhuma configuração real do operador entra no app
 * (PORT, Seed:*, ConnectionStrings:*, ASPNETCORE_URLS etc.). Só variáveis de runtime/SDK que o
 * host precisa para achar o dotnet, o cache do NuGet e os diretórios temporários são herdadas.
 */
const runtimeEnvAllowlist = new Set(
  isWindows
    ? [
        'PATH', 'PATHEXT', 'SYSTEMROOT', 'WINDIR', 'SYSTEMDRIVE', 'COMSPEC', 'TEMP', 'TMP',
        'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH', 'APPDATA', 'LOCALAPPDATA', 'PROGRAMDATA',
        'PROGRAMFILES', 'PROGRAMFILES(X86)', 'COMMONPROGRAMFILES', 'PROGRAMW6432', 'PUBLIC',
        'PROCESSOR_ARCHITECTURE', 'DOTNET_ROOT', 'DOTNET_ROOT(X86)', 'DOTNET_HOST_PATH',
        'DOTNET_CLI_HOME', 'DOTNET_CLI_TELEMETRY_OPTOUT', 'DOTNET_SKIP_FIRST_TIME_EXPERIENCE',
        'DOTNET_NOLOGO', 'NUGET_PACKAGES',
      ]
    : [
        'PATH', 'HOME', 'TMPDIR', 'TMP', 'TEMP', 'USER', 'LOGNAME', 'LANG', 'LC_ALL',
        'DOTNET_ROOT', 'DOTNET_HOST_PATH', 'DOTNET_CLI_HOME', 'DOTNET_CLI_TELEMETRY_OPTOUT',
        'DOTNET_SKIP_FIRST_TIME_EXPERIENCE', 'DOTNET_NOLOGO', 'NUGET_PACKAGES',
      ],
);

function runtimeEnv() {
  const env = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined && runtimeEnvAllowlist.has(key.toUpperCase())) env[key] = value;
  }
  return env;
}

async function resolveDockerContainer(deadline) {
  if (dockerContainerId || !dockerCidFile) return dockerContainerId ?? null;
  // O cancelamento pode chegar antes de o CLI gravar o cidfile. O nome único (passado no
  // docker run) permite achar e parar o contêiner mesmo nessa janela.
  const until = Math.min(Date.now() + DOCKER_RESOLVE_MAX_MS, deadline);
  while (Date.now() < until) {
    if (existsSync(dockerCidFile)) {
      try {
        const id = readFileSync(dockerCidFile, 'utf8').trim();
        if (id) {
          dockerContainerId = id;
          return id;
        }
      } catch { /* arquivo ainda sendo escrito ou já removido */ }
    }
    const inspect = await runBounded(
      'docker',
      ['inspect', '--format', '{{.Id}}', dockerName],
      until,
      DOCKER_INSPECT_TIMEOUT_MS,
    );
    if (inspect.ok) {
      const id = inspect.stdout.trim();
      if (id) {
        dockerContainerId = id;
        return id;
      }
    }
    if (Date.now() >= until) break;
    await delay(Math.max(0, Math.min(100, until - Date.now())));
  }
  return null;
}

function removeRunDir() {
  if (!existsSync(runDir)) return;
  const resolved = realpathSync(runDir);
  if (!resolved.startsWith(tempRoot + sep) || !resolved.includes(`${sep}fa-integration-`)) {
    throw new Error(`Diretório temporário inesperado: ${resolved}`);
  }
  rmSync(resolved, { recursive: true, force: true });
}

async function cleanupOnce() {
  // Prazo absoluto: cada etapa só pode consumir o que ainda resta do orçamento único.
  const deadline = Date.now() + SHUTDOWN_BUDGET_MS;
  await Promise.all([...children].reverse().map(async (child) => {
    try {
      await stopProcessTree(child, deadline);
    } catch (error) {
      process.stderr.write(`[integration] falha ao encerrar o filho ${child.pid}: ${error}\n`);
    }
  }));
  const container = await resolveDockerContainer(deadline);
  if (container) {
    const stopped = await runBounded(
      'docker',
      ['stop', '-t', '2', container],
      deadline,
      DOCKER_STOP_TIMEOUT_MS,
    );
    if (!stopped.ok && remaining(deadline) > 0) {
      await runBounded('docker', ['kill', container], deadline, DOCKER_KILL_TIMEOUT_MS);
    }
  }
  removeRunDir();
}

let cleanupPromise = null;
function cleanup() {
  if (!cleanupPromise) cleanupPromise = cleanupOnce();
  return cleanupPromise;
}

const onSignal = (signal) => {
  // Sinal repetido durante a limpeza não abrevia o cleanup: só o primeiro inicia e o
  // handler permanece registrado para que o padrão do Node não encerre a fase no meio.
  if (interrupted) return;
  interrupted = signal;
  cleanup()
    .catch((error) => process.stderr.write(`[integration] falha na limpeza após ${signal}: ${error.stack ?? error}\n`))
    .finally(() => process.exit(signalExitCode(signal)));
};
process.on('SIGINT', () => onSignal('SIGINT'));
process.on('SIGTERM', () => onSignal('SIGTERM'));

console.log(`[integration] fase ${recoveryPhase ? 'recovery (banco isolado)' : 'normal (sem recuperação)'}`);

let exitCode = 1;
try {
  if (!existsSync(nextBin) || !existsSync(playwrightBin)) {
    throw new Error('Dependências web ausentes: execute npm --prefix apps/web ci.');
  }
  const [apiPort, webPort] = await Promise.all([freePort(), freePort()]);
  if (apiPort === webPort) throw new Error('Portas de teste coincidiram; tente novamente.');
  const apiOrigin = `http://127.0.0.1:${apiPort}`;
  const webOrigin = `http://127.0.0.1:${webPort}`;
  // Código fictício, gerado por execução, sem .env nem configuração real. A API aceita no máximo
  // 10 minutos; 8 minutos cobrem a subida da fase isolada sem imprimir o valor.
  const adminRecoveryCode = recoveryPhase ? randomBytes(24).toString('hex') : null;
  const adminRecoveryExpiresAt = recoveryPhase ? new Date(Date.now() + 8 * 60_000).toISOString() : null;
  const testSettings = {
    ASPNETCORE_ENVIRONMENT: 'Development',
    Database__UseSqlite: 'true',
    // As fixtures criam jogadores pelo cadastro aberto, que é fechado por padrão.
    Auth__AllowSelfRegistration: 'true',
    Database__InitializeOnStartup: 'true',
    MercadoPago__UseSandboxSimulator: 'true',
    WebPush__Mode: 'Simulator',
    Seed__AdminPhone: '11999999999',
    Seed__AdminSetupCode: 'codigo-de-configuracao-teste-2026',
  };
  if (recoveryPhase) {
    testSettings.Seed__AdminRecoveryCode = adminRecoveryCode;
    testSettings.Seed__AdminRecoveryExpiresAt = adminRecoveryExpiresAt;
  }
  let api;
  if (localDotnet10()) {
    api = start('dotnet', ['run', '--project', apiProject, '--urls', apiOrigin], {
      cwd: repoDir,
      env: { ...runtimeEnv(), ...testSettings, ConnectionStrings__Default: `Data Source=${join(runDir, 'integration.db')}` },
    }, 'api');
  } else {
    const cidFile = join(runDir, 'container.cid');
    dockerCidFile = cidFile;
    const containerSettings = {
      ...testSettings,
      ConnectionStrings__Default: 'Data Source=/testdata/integration.db',
      PORT: '5080',
    };
    api = start('docker', [
      'run', '--rm', '--name', dockerName, '--cidfile', cidFile,
      '-p', `127.0.0.1:${apiPort}:5080`,
      '-v', `${repoDir}:/src`, '-v', `${runDir}:/testdata`,
      '-w', '/src',
      ...Object.entries(containerSettings).flatMap(([key, value]) => ['-e', `${key}=${value}`]),
      'mcr.microsoft.com/dotnet/sdk:10.0', 'dotnet', 'run', '--project', apiProject, '--urls', 'http://0.0.0.0:5080',
    ], { cwd: repoDir, env: process.env }, 'api');
    const cidTimer = setInterval(() => {
      try {
        if (existsSync(cidFile)) dockerContainerId = readFileSync(cidFile, 'utf8').trim();
      } catch { /* arquivo ainda sendo escrito ou já removido */ }
    }, 500);
    cidTimer.unref();
  }
  await ready(`${apiOrigin}/health/ready`, api, 'API', Number(process.env.E2E_API_STARTUP_TIMEOUT_MS ?? 180_000));
  const web = start(process.execPath, [nextBin, 'dev', '--hostname', '127.0.0.1', '--port', String(webPort)], {
    cwd: webDir,
    env: { ...process.env, API_ORIGIN: apiOrigin, NEXT_PUBLIC_API_URL: '' },
  }, 'web');
  await ready(`${webOrigin}/login`, web, 'Web');
  const userArgs = process.argv.slice(2);
  const playwrightArgs = [...userArgs];
  if (recoveryPhase) {
    // Sem --grep, a fase isolada roda apenas os cenários de recuperação. Com --grep, o próprio
    // filtro do operador escolhe o cenário; o teste sem recuperação se auto-omite nesta fase.
    const hasGrep = userArgs.some((arg) => arg === '--grep' || arg === '-g' || arg.startsWith('--grep='));
    if (!hasGrep) playwrightArgs.push('--grep', '@recovery-active');
  } else {
    const hasGrepInvert = userArgs.some((arg) => arg === '--grep-invert' || arg.startsWith('--grep-invert='));
    if (!hasGrepInvert) playwrightArgs.push('--grep-invert', '@recovery-active');
  }
  const testEnv = {
    ...process.env,
    E2E_BASE_URL: webOrigin,
    E2E_API_ORIGIN: apiOrigin,
    E2E_DB_PATH: join(runDir, 'integration.db'),
  };
  if (recoveryPhase) testEnv.E2E_ADMIN_RECOVERY_CODE = adminRecoveryCode;
  else delete testEnv.E2E_ADMIN_RECOVERY_CODE;
  const tests = start(process.execPath, [playwrightBin, 'test', '--config', 'playwright.integration.config.ts', ...playwrightArgs], {
    cwd: webDir,
    env: testEnv,
  }, 'playwright');
  exitCode = await new Promise((ok, fail) => {
    tests.child.once('error', fail);
    tests.child.once('exit', (code) => ok(code ?? 1));
  });
} catch (error) {
  // Interrupção esperada já é reportada pelo handler de sinal; falhas reais continuam visíveis.
  if (!interrupted) process.stderr.write(`${error.stack ?? error}\n`);
} finally {
  try {
    await cleanup();
  } catch (error) {
    process.stderr.write(`[integration] falha na limpeza: ${error.stack ?? error}\n`);
    if (!exitCode) exitCode = 1;
  }
}
process.exitCode = interrupted ? signalExitCode(interrupted) : exitCode;
