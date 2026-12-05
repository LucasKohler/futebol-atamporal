import { spawn, execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const webDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repoDir = resolve(webDir, '..', '..');
const phase = process.env.FA_INTEGRATION_PHASE;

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
  const runPhase = (name, args) => new Promise((ok, fail) => {
    const child = spawn(process.execPath, [scriptPath, ...args], {
      cwd: process.cwd(),
      env: { ...process.env, FA_INTEGRATION_PHASE: name },
      stdio: 'inherit',
    });
    child.once('error', fail);
    child.once('exit', (code) => ok(code ?? 1));
  });
  try {
    let code = await runPhase(recoverySpecific ? 'recovery' : 'normal', userArgs);
    if (!recoverySpecific && grepArg === null && !hasGrepInvert && code === 0) {
      const recoveryArgs = userArgs.length ? [...userArgs, '--pass-with-no-tests'] : userArgs;
      code = await runPhase('recovery', recoveryArgs);
    }
    process.exit(code);
  } catch (error) {
    process.stderr.write(`${error.stack ?? error}\n`);
    process.exit(1);
  }
}

const recoveryPhase = phase === 'recovery';
const tempRoot = realpathSync(tmpdir());
const runDir = mkdtempSync(join(tempRoot, 'fa-integration-'));
const nextBin = join(webDir, 'node_modules', 'next', 'dist', 'bin', 'next');
const playwrightBin = join(webDir, 'node_modules', '@playwright', 'test', 'cli.js');
const apiProject = 'apps/api/src/FutebolAtemporal.Api/FutebolAtemporal.Api.csproj';
const children = [];
let dockerContainerId;
let dockerCidFile;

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
  const child = spawn(command, args, { ...options, stdio: ['ignore', 'pipe', 'pipe'] });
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
    if (processInfo.child.exitCode !== null) {
      throw new Error(`${label} encerrou com código ${processInfo.child.exitCode}.\n${processInfo.recent()}`);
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
  try {
    return execFileSync('dotnet', ['--version'], { encoding: 'utf8', timeout: 5000 }).trim().startsWith('10.');
  } catch { return false; }
}

async function cleanup() {
  if (!dockerContainerId && dockerCidFile && existsSync(dockerCidFile)) {
    dockerContainerId = readFileSync(dockerCidFile, 'utf8').trim();
  }
  if (dockerContainerId) {
    try { execFileSync('docker', ['stop', '-t', '2', dockerContainerId], { stdio: 'ignore', timeout: 10000 }); }
    catch { /* o processo já pode ter saído */ }
  }
  for (const child of children.reverse()) {
    if (child.exitCode === null && child.pid) {
      try {
        if (process.platform === 'win32') execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', timeout: 10000 });
        else child.kill('SIGTERM');
      } catch { /* encerrado */ }
    }
  }
  const resolved = realpathSync(runDir);
  if (!resolved.startsWith(tempRoot + sep) || !resolved.includes(`${sep}fa-integration-`)) {
    throw new Error(`Diretório temporário inesperado: ${resolved}`);
  }
  rmSync(resolved, { recursive: true, force: true });
}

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
  const common = {
    ...process.env,
    ASPNETCORE_ENVIRONMENT: 'Development',
    Database__UseSqlite: 'true',
    Database__InitializeOnStartup: 'true',
    MercadoPago__UseSandboxSimulator: 'true',
    WebPush__Mode: 'Simulator',
    Seed__AdminPhone: '11999999999',
    Seed__AdminSetupCode: 'codigo-de-configuracao-teste-2026',
  };
  if (recoveryPhase) {
    common.Seed__AdminRecoveryCode = adminRecoveryCode;
    common.Seed__AdminRecoveryExpiresAt = adminRecoveryExpiresAt;
  } else {
    // Garante ausência de recuperação mesmo se o shell do operador tiver os seeds.
    delete common.Seed__AdminRecoveryCode;
    delete common.Seed__AdminRecoveryExpiresAt;
  }
  let api;
  if (localDotnet10()) {
    api = start('dotnet', ['run', '--project', apiProject, '--urls', apiOrigin], {
      cwd: repoDir,
      env: { ...common, ConnectionStrings__Default: `Data Source=${join(runDir, 'integration.db')}` },
    }, 'api');
  } else {
    const cidFile = join(runDir, 'container.cid');
    dockerCidFile = cidFile;
    api = start('docker', [
      'run', '--rm', '--cidfile', cidFile,
      '-p', `127.0.0.1:${apiPort}:5080`,
      '-v', `${repoDir}:/src`, '-v', `${runDir}:/testdata`,
      '-w', '/src',
      ...Object.entries({ ...common, ConnectionStrings__Default: 'Data Source=/testdata/integration.db', PORT: '5080' })
        .filter(([key]) => ['ASPNETCORE_ENVIRONMENT', 'Database__UseSqlite', 'Database__InitializeOnStartup', 'MercadoPago__UseSandboxSimulator', 'WebPush__Mode', 'Seed__AdminPhone', 'Seed__AdminSetupCode', 'Seed__AdminRecoveryCode', 'Seed__AdminRecoveryExpiresAt', 'ConnectionStrings__Default', 'PORT'].includes(key))
        .flatMap(([key, value]) => ['-e', `${key}=${value}`]),
      'mcr.microsoft.com/dotnet/sdk:10.0', 'dotnet', 'run', '--project', apiProject, '--urls', 'http://0.0.0.0:5080',
    ], { cwd: repoDir, env: process.env }, 'api');
    const cidTimer = setInterval(() => {
      if (existsSync(cidFile)) dockerContainerId = readFileSync(cidFile, 'utf8').trim();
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
  process.stderr.write(`${error.stack ?? error}\n`);
} finally {
  await cleanup();
}
process.exitCode = exitCode;
