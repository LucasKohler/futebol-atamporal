<div align="center">
  <img src="apps/web/public/icons/icon-192.png" width="96" alt="Futebol Atemporal" />

  <h1>Futebol Atemporal</h1>

  <p><strong>Pelada organizada, do sorteio ao Pix.</strong></p>

  <p>Web app mobile-first para peladas semanais: lista e fila com prioridade de mensalistas, mensalidades, sorteio equilibrado, pós-jogo, rankings e histórico.</p>

  <p>Pensado para grupos pequenos (<strong>até ~50 usuários</strong>): monólito modular simples, sem filas, caches distribuídos ou rate-limit artificial.</p>

  <p>
    <img src="https://img.shields.io/badge/Next.js-15-000000?style=for-the-badge&logo=nextdotjs&logoColor=white" alt="Next.js 15" />
    <img src="https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
    <img src="https://img.shields.io/badge/Tailwind_CSS-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS" />
    <img src="https://img.shields.io/badge/.NET-10-512BD4?style=for-the-badge&logo=dotnet&logoColor=white" alt=".NET 10" />
  </p>

  <p>
    <img src="https://img.shields.io/badge/PostgreSQL-4169E1?style=for-the-badge&logo=postgresql&logoColor=white" alt="PostgreSQL" />
    <img src="https://img.shields.io/badge/SQLite-003B57?style=for-the-badge&logo=sqlite&logoColor=white" alt="SQLite" />
    <img src="https://img.shields.io/badge/Docker-2496ED?style=for-the-badge&logo=docker&logoColor=white" alt="Docker" />
    <img src="https://img.shields.io/badge/PWA-5A0FC8?style=for-the-badge&logo=pwa&logoColor=white" alt="PWA" />
  </p>

  <p>
    <a href="https://github.com/LucasKohler/futebol-atamporal/actions/workflows/ci-zero-token.yml">
      <img src="https://github.com/LucasKohler/futebol-atamporal/actions/workflows/ci-zero-token.yml/badge.svg" alt="CI (ci-zero-token)" />
    </a>
  </p>

  <p>
    <a href="#-features">Features</a> ·
    <a href="#-screenshots">Screenshots</a> ·
    <a href="#-stack">Stack</a> ·
    <a href="#-como-rodar">Como rodar</a> ·
    <a href="#-documentação">Docs</a>
  </p>
</div>

## 📱 Screenshots

<table>
  <tr>
    <td align="center">
      <img src="docs/screenshots/login.png" width="200" alt="Login" /><br />
      <sub><b>Login</b><br />Entrada pelo celular</sub>
    </td>
    <td align="center">
      <img src="docs/screenshots/home.png" width="200" alt="Home do jogador" /><br />
      <sub><b>Home</b><br />Próxima ação da rodada</sub>
    </td>
    <td align="center">
      <img src="docs/screenshots/partida.png" width="200" alt="Lista da partida" /><br />
      <sub><b>Partida</b><br />Lista, fila e presença</sub>
    </td>
  </tr>
  <tr>
    <td align="center">
      <img src="docs/screenshots/rankings.png" width="200" alt="Rankings" /><br />
      <sub><b>Rankings</b><br />Artilharia, cores e prêmios</sub>
    </td>
    <td align="center">
      <img src="docs/screenshots/perfil.png" width="200" alt="Perfil do jogador" /><br />
      <sub><b>Perfil</b><br />Histórico e gols do mês</sub>
    </td>
    <td align="center">
      <img src="docs/screenshots/pagamentos.png" width="200" alt="Pagamentos e Pix" /><br />
      <sub><b>Pagamentos</b><br />Mensalidade, diárias e Pix</sub>
    </td>
  </tr>
  <tr>
    <td align="center">
      <img src="docs/screenshots/avisos.png" width="200" alt="Central de avisos" /><br />
      <sub><b>Avisos</b><br />Lista, fila e fim da pelada</sub>
    </td>
    <td align="center">
      <img src="docs/screenshots/admin.png" width="200" alt="Central do admin" /><br />
      <sub><b>Admin</b><br />Etapa da rodada e módulos</sub>
    </td>
    <td align="center">
      <img src="docs/screenshots/sorteio.png" width="200" alt="Sorteio 3 cores" /><br />
      <sub><b>Sorteio</b><br />Times equilibrados em 3 cores</sub>
    </td>
  </tr>
</table>

> [!NOTE]
> Capturas reais em 375 × 812, geradas com Playwright e a API simulada em memória (sem banco e sem dotnet). Para refazer: `README_SHOTS_DIR=../../docs/screenshots npx playwright test readme-screenshots --project=mobile-375` dentro de `apps/web`.

## ✨ Features

| Área | O que faz |
|------|-----------|
| 🔐 Auth | Cadastro celular+nome, login só celular, cookie `fa_auth`, apelido admin |
| ⚽ Partidas | CRUD, estados, inscrição/desistência, capacidade |
| ⏳ Fila | Waitlist + promoção; mensalistas sobem primeiro |
| 💳 Mensalistas | Vínculo, competências e lançamentos de pagamento |
| 🎲 Sorteio | Snake-draft seeded e equilibrado |
| 🏆 Pós-jogo | Presença, placar, craque (MOTM), avaliações |
| 📊 Rankings | Classificação e histórico do jogador |
| 🛠️ Admin | Gestão da lista, mensalistas, sorteio e registro pós-jogo |

## 🧱 Stack

| Camada | Tecnologias |
|--------|-------------|
| 🎨 Frontend | Next.js 15 (App Router), TypeScript, Tailwind CSS |
| ⚙️ Backend | ASP.NET Core (.NET 10), EF Core, Identity |
| 🗄️ Banco | SQLite em Development · PostgreSQL via Docker Compose |
| 🔑 Auth | cookies cross-origin com `credentials: "include"` |

## 🗂️ Estrutura

```
apps/web          Frontend (Next.js)
apps/api          Backend (solution .slnx)
docs/             PRD, design, arquitetura, regras, ADRs
references/       Exportação Stitch (referência visual)
docker-compose.yml
```

## 🚀 Como rodar

### Pré-requisitos

- .NET 10 SDK
- Node.js 20+ (22 recomendado) e npm
- Docker Desktop (opcional; Compose/PostgreSQL)
- WSL2 no Windows é recomendado para `dotnet` / scripts bash

### Development (sem Docker)

```bash
# API (SQLite + seed admin) — porta 5080
dotnet run --project apps/api/src/FutebolAtemporal.Api

# Web (outro terminal)
cd apps/web
# .env.local opcional — sem NEXT_PUBLIC_API_URL o browser usa /api (proxy Next → :5080)
npm install
npm run dev
```

| Serviço | URL |
|---------|-----|
| Web | http://localhost:3000 |
| API | http://localhost:5080 |
| Health | http://localhost:5080/health |
| Swagger | http://localhost:5080/swagger |

> [!NOTE]
> **Admin seed:** celular `11999999999` (nome Administrador). Sem senha.

> [!TIP]
> Sem `NEXT_PUBLIC_API_URL`, o browser chama `/api` e o Next faz proxy para a API na `:5080` — os cookies de sessão funcionam no mesmo domínio. Defina a variável só quando o browser precisar falar direto com a API.

### Docker Compose

```bash
cp .env.example .env
docker compose up -d --build
```

Com Compose, a API usa PostgreSQL (`Database__UseSqlite=false`).

## 🗃️ Migrations

<details>
<summary><strong>Atualizar o banco em PostgreSQL ou SQLite</strong></summary>

Configure a conexão de destino em `ConnectionStrings__Default`. A partir da raiz do repositório, escolha o contexto do mesmo provedor:

```bash
# PostgreSQL
Database__UseSqlite=false dotnet ef database update --project apps/api/src/FutebolAtemporal.Infrastructure --startup-project apps/api/src/FutebolAtemporal.Api --context PostgresAppDbContext

# SQLite
Database__UseSqlite=true dotnet ef database update --project apps/api/src/FutebolAtemporal.Infrastructure --startup-project apps/api/src/FutebolAtemporal.Api --context AppDbContext
```

Ao alterar o modelo, gere e valide a migration para os dois contextos.

> [!WARNING]
> A primeira migration nativa do PostgreSQL exige um esquema da aplicação vazio. Para um PostgreSQL que já tenha tabelas da aplicação ou histórico de migrations, restaure uma cópia e compare os tipos, as restrições e o histórico com a linha de base nativa antes de planejar a adoção.

</details>

## 🧪 Testes

```bash
# API
dotnet test apps/api/FutebolAtemporal.slnx

# Web: qualidade e unitários
cd apps/web && npm run lint && npm run typecheck && npm run test

# Web: build de produção
cd apps/web && npm run build

# E2E (API simulada, sem dotnet)
cd apps/web && npx playwright test jornada-principal
```

## 📚 Documentação

| Doc | Conteúdo |
|-----|----------|
| [docs/PRD.md](docs/PRD.md) | Requisitos de produto |
| [docs/DESIGN.md](docs/DESIGN.md) | Design system |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Arquitetura |
| [docs/DOMAIN_RULES.md](docs/DOMAIN_RULES.md) | Regras de negócio |
| [docs/DATA_MODEL.md](docs/DATA_MODEL.md) | Modelo de dados |
| [docs/ROADMAP.md](docs/ROADMAP.md) | Fases (0–6 concluídas) |
| [docs/API.md](docs/API.md) | Contrato da API |
| [docs/DECISIONS.md](docs/DECISIONS.md) | ADRs |
| [docs/TESTING.md](docs/TESTING.md) | Estratégia de testes |
| [docs/STITCH_EXPORT_AUDIT.md](docs/STITCH_EXPORT_AUDIT.md) | Auditoria Stitch |

<div align="center">
  <sub>Feito para jogar bola com os amigos, toda quinta.</sub>
</div>
