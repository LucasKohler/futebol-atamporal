# Testes de integração

Na raiz do repositório, instale as dependências com `npm --prefix apps/web ci` e o Chromium do Playwright com `npm --prefix apps/web exec -- playwright install chromium`.

- `npm --prefix apps/web run test:integration`: abre a web e a API reais, usa SQLite temporário e simuladores Pix/push; exige Docker com SDK .NET 10 ou .NET 10 local. O comando remove o banco e encerra os processos ao terminar.
- `npm --prefix apps/web run test:integration -- --grep <ID>`: executa um cenário específico da matriz em `e2e/integration/coverage.md`.
- `npm --prefix apps/web run test:e2e`: suíte Playwright de apresentação com respostas de API simuladas em `page.route`; ela não valida integração com a API.

Cada cenário integrado prepara apenas pré-condições pelas APIs reais ou fixtures justificadas. O resultado testado deve vir da ação do usuário e ser conferido depois de recarga ou em outra sessão quando houver persistência. A suíte usa um banco novo por execução e, por enquanto, um worker Playwright para evitar interferência entre cenários; cenários novos devem criar usuários e partidas próprios.

---

This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
