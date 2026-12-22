<div align="center">
  <img src="docs/assets/banner.png" width="100%" alt="Futebol Atemporal: pelada organizada, do sorteio ao Pix. Telas de sorteio, início e rankings." />

  <h1>Futebol Atemporal</h1>

  <p>O app da pelada semanal: lista e fila, sorteio equilibrado, súmula ao vivo,<br />
  pagamentos e rankings, tudo pelo celular.</p>

  <p>
    <a href="https://github.com/LucasKohler/futebol-atamporal/actions/workflows/ci-zero-token.yml"><img src="https://github.com/LucasKohler/futebol-atamporal/actions/workflows/ci-zero-token.yml/badge.svg" alt="CI (ci-zero-token)" /></a>
  </p>

  <p>
    <img src="https://img.shields.io/badge/Next.js_15-1C1C20?style=flat-square&logo=nextdotjs&logoColor=FFC20E" alt="Next.js 15" />
    <img src="https://img.shields.io/badge/TypeScript-1C1C20?style=flat-square&logo=typescript&logoColor=FFC20E" alt="TypeScript" />
    <img src="https://img.shields.io/badge/Tailwind_CSS-1C1C20?style=flat-square&logo=tailwindcss&logoColor=FFC20E" alt="Tailwind CSS" />
    <img src="https://img.shields.io/badge/.NET_10-1C1C20?style=flat-square&logo=dotnet&logoColor=FFC20E" alt=".NET 10" />
    <img src="https://img.shields.io/badge/PostgreSQL-1C1C20?style=flat-square&logo=postgresql&logoColor=FFC20E" alt="PostgreSQL" />
    <img src="https://img.shields.io/badge/Docker-1C1C20?style=flat-square&logo=docker&logoColor=FFC20E" alt="Docker" />
    <img src="https://img.shields.io/badge/PWA-1C1C20?style=flat-square&logo=pwa&logoColor=FFC20E" alt="PWA" />
  </p>

  <p>
    <a href="#a-rodada-de-ponta-a-ponta"><b>A rodada</b></a> ·
    <a href="#telas"><b>Telas</b></a> ·
    <a href="#como-rodar"><b>Como rodar</b></a> ·
    <a href="#arquitetura"><b>Arquitetura</b></a> ·
    <a href="#testes"><b>Testes</b></a> ·
    <a href="#documentação"><b>Documentação</b></a>
  </p>
</div>

## A rodada, de ponta a ponta

```mermaid
flowchart LR
  A([Lista abre]) --> B[Inscrição<br/>e fila] --> C[Sorteio<br/>equilibrado] --> D[Súmula<br/>ao vivo] --> E[Fim e<br/>melhores] --> F([Pix e<br/>rankings])
  classDef passo fill:#1C1C20,stroke:#FFC20E,color:#F5F5F4
  classDef ponta fill:#FFC20E,stroke:#FFC20E,color:#050506
  class B,C,D,E passo
  class A,F ponta
```

| | O que o app resolve |
|:--|:--|
| **Lista e fila** | Inscrição, desistência e limite de vagas. Mensalistas têm prioridade, e quem está na fila sobe quando abre vaga. |
| **Sorteio** | Times equilibrados pelas notas dos jogadores, com opção de refazer ou trocar jogadores. |
| **Dia de jogo** | Gols lançados com um toque, checagem de presença, placar e melhores do dia. |
| **Pagamentos** | Mensalidades e diárias, com Pix pelo app. |
| **Rankings** | Artilharia, desempenho por cor, prêmios e histórico de cada jogador. |
| **Administração** | Elenco, partidas, mensalistas, avisos e registro pós-jogo em um só lugar. |

Feito para grupos pequenos, de **até cerca de 50 pessoas**. Por isso a arquitetura é um monólito modular simples, sem filas de mensagens nem caches distribuídos.

## Telas

### Para quem joga

<table>
  <tr>
    <td align="center" width="33%">
      <img src="docs/screenshots/home.png" width="230" alt="Tela: Início" /><br />
      <b>Início</b><br /><sub>Próxima ação da rodada</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/screenshots/partida.png" width="230" alt="Tela: Partida" /><br />
      <b>Partida</b><br /><sub>Lista, fila e presença</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/screenshots/rankings.png" width="230" alt="Tela: Rankings" /><br />
      <b>Rankings</b><br /><sub>Artilharia, cores e prêmios</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="33%">
      <img src="docs/screenshots/perfil.png" width="230" alt="Tela: Perfil" /><br />
      <b>Perfil</b><br /><sub>Histórico e gols do mês</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/screenshots/pagamentos.png" width="230" alt="Tela: Pagamentos" /><br />
      <b>Pagamentos</b><br /><sub>Mensalidade, diárias e Pix</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/screenshots/avisos.png" width="230" alt="Tela: Avisos" /><br />
      <b>Avisos</b><br /><sub>Lista, fila e fim da pelada</sub>
    </td>
  </tr>
</table>

### Para quem organiza

<table>
  <tr>
    <td align="center" width="33%">
      <img src="docs/screenshots/admin.png" width="230" alt="Tela: Central do admin" /><br />
      <b>Central do admin</b><br /><sub>Etapa da rodada e módulos</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/screenshots/sorteio.png" width="230" alt="Tela: Sorteio" /><br />
      <b>Sorteio</b><br /><sub>Equilíbrio entre as cores</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/screenshots/login.png" width="230" alt="Tela: Entrada" /><br />
      <b>Entrada</b><br /><sub>Acesso pelo celular</sub>
    </td>
  </tr>
</table>

### Dia de jogo e Pix, no protótipo

<table>
  <tr>
    <td align="center" width="33%">
      <img src="docs/screenshots/stitch-sumula.png" width="230" alt="Tela: Súmula ao vivo" /><br />
      <b>Súmula ao vivo</b><br /><sub>Um toque em quem marcou</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/screenshots/stitch-fim.png" width="230" alt="Tela: Fim e melhores" /><br />
      <b>Fim e melhores</b><br /><sub>Classificação e presença</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/screenshots/stitch-pix.png" width="230" alt="Tela: Pagar com Pix" /><br />
      <b>Pagar com Pix</b><br /><sub>QR Code e copia e cola</sub>
    </td>
  </tr>
</table>

<sub>As telas das duas primeiras seções são capturas do app com dados de exemplo. As três últimas são do protótipo no Google Stitch e podem ter pequenas diferenças em relação ao app.</sub>

<details>
<summary><b>Refazer as capturas do app</b></summary>

Dentro de `apps/web`, com a API simulada em memória (sem banco e sem dotnet), em 375 × 812:

```bash
README_SHOTS_DIR=../../docs/screenshots npx playwright test readme-screenshots --project=mobile-375
```

</details>

## Como rodar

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
> **Admin de exemplo:** celular `11999999999` (nome Administrador).

> [!TIP]
> Sem `NEXT_PUBLIC_API_URL`, o browser chama `/api` e o Next faz proxy para a API na `:5080` — os cookies de sessão funcionam no mesmo domínio. Defina a variável só quando o browser precisar falar direto com a API.

### Docker Compose

```bash
cp .env.example .env
docker compose up -d --build
```

Com Compose, a API usa PostgreSQL (`Database__UseSqlite=false`).

### Migrations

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

## Arquitetura

```mermaid
flowchart LR
  N([Navegador / PWA]) --> W[apps/web<br/>Next.js 15] -->|/api| A[apps/api<br/>ASP.NET Core] --> D[(PostgreSQL<br/>ou SQLite)]
  classDef no fill:#1C1C20,stroke:#FFC20E,color:#F5F5F4
  class N,W,A,D no
```

| Camada | Tecnologias |
|:--|:--|
| **Frontend** | Next.js 15 (App Router), TypeScript, Tailwind CSS |
| **Backend** | ASP.NET Core (.NET 10), EF Core, Identity |
| **Banco** | SQLite em Development, PostgreSQL via Docker Compose |
| **Sessão** | Cookie `fa_auth`, com `credentials: "include"` |

```
apps/web          Frontend (Next.js)
apps/api          Backend (solution .slnx)
docs/             PRD, design, arquitetura, regras, ADRs
infra/            Scripts de provisionamento e deploy da API
references/       Exportação do Stitch (referência visual)
```

## Testes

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

## Documentação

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
| [docs/DEPLOY_VERCEL_CLOUDRUN_NEON.md](docs/DEPLOY_VERCEL_CLOUDRUN_NEON.md) | Deploy com Vercel, Cloud Run e Neon |
| [docs/STITCH_EXPORT_AUDIT.md](docs/STITCH_EXPORT_AUDIT.md) | Auditoria Stitch |

<div align="center">
  <img src="apps/web/public/icons/icon-192.png" width="64" alt="Ícone do Futebol Atemporal" /><br />
  <sub>Feito para jogar bola com os amigos, toda quinta.</sub>
</div>
