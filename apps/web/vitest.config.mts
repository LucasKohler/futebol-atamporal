import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Testes de lógica rodam em node; testes de componente (.test.tsx) declaram `// @vitest-environment jsdom`.
export default defineConfig({
  oxc: { jsx: { runtime: "automatic" } },
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: { include: ["src/**/*.test.{ts,tsx}"] },
});
