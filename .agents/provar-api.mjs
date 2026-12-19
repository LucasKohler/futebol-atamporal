import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const names = [];

for (const file of process.argv.slice(2)) {
  if (!file.endsWith(".cs")) {
    continue;
  }

  const name = path.basename(file, ".cs");
  if (!/^[A-Za-z0-9_]+$/.test(name)) {
    console.error(`Nome de teste invalido: ${name}`);
    continue;
  }

  names.push(name);
}

if (names.length === 0) {
  console.error("Nenhum arquivo .cs valido foi informado.");
  process.exit(2);
}

const filter = names.map((name) => `FullyQualifiedName~${name}`).join("|");
const localDotnet = path.join(
  os.homedir(),
  ".dotnet",
  process.platform === "win32" ? "dotnet.exe" : "dotnet",
);
const dotnet = fs.existsSync(localDotnet) ? localDotnet : "dotnet";

const result = spawnSync(
  dotnet,
  ["test", "FutebolAtemporal.slnx", "--filter", filter],
  { stdio: "inherit" },
);

process.exit(result.status ?? 1);
