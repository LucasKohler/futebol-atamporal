# API — Futebol Atemporal

Base: `http://localhost:5080` · Auth: cookie `fa_auth` · JSON camelCase · erros Problem Details

## Health

| Método | Path | Auth |
|--------|------|------|
| GET | `/health` | no |
| GET | `/health/ready` | no |

## Auth

| Método | Path | Descrição |
|--------|------|-----------|
| POST | `/api/auth/register` | `{ phone, displayName }` + cookie |
| POST | `/api/auth/login` | `{ phone }` + cookie |
| POST | `/api/auth/logout` | Logout |
| GET | `/api/auth/me` | Usuário + memberships (`phone`, `registeredName`, `nickname`, `displayName`) |

Rate limit: não aplicável neste tamanho de grupo.

## Groups

| Método | Path |
|--------|------|
| GET | `/api/groups/current` |
| GET | `/api/groups/{groupId}` |
| GET | `/api/groups/{groupId}/players` | Lista jogadores (admin) |
| PUT | `/api/groups/{groupId}/players/{playerProfileId}/nickname` | Apelido fixo (admin) |

## Matches & registrations

| Método | Path |
|--------|------|
| POST | `/api/matches` |
| GET | `/api/matches?groupId=` |
| GET | `/api/matches/upcoming?groupId=` |
| GET | `/api/matches/{id}` |
| PUT | `/api/matches/{id}` |
| POST | `/api/matches/{id}/transition` |
| POST | `/api/matches/{id}/join` |
| POST | `/api/matches/{id}/leave` |
| POST | `/api/matches/{id}/registrations/{playerProfileId}/remove` |

## Memberships & payments

| Método | Path |
|--------|------|
| GET | `/api/groups/{groupId}/memberships` |
| POST | `/api/groups/{groupId}/memberships` |
| POST | `/api/groups/{groupId}/memberships/{id}/status` |
| POST | `/api/groups/{groupId}/memberships/periods` |
| GET | `/api/groups/{groupId}/memberships/payments` |
| PUT | `/api/groups/{groupId}/memberships/{id}/payments/{periodId}` |

## Draw & results

| Método | Path |
|--------|------|
| GET/POST | `/api/matches/{id}/draw` |
| POST | `/api/matches/{id}/draw/{drawId}/confirm` |
| POST | `/api/matches/{id}/draw/{drawId}/swap` |

Times do sorteio de 3 cores: `color` = `"Laranja"`, `"Vermelho"` ou `"Verde"` (`null` em sorteios antigos A/B).
| GET | `/api/matches/{id}/result` |
| POST | `/api/matches/{id}/result/close` |

## Rankings & history

| Método | Path |
|--------|------|
| GET | `/api/groups/{groupId}/rankings?sortBy=wins\|winrate\|rating\|motm` |
| GET | `/api/players/{playerProfileId}/history` |

## Pix (simulador de desenvolvimento)

Só existem com `MercadoPago:UseSandboxSimulator=true`; fora do simulador respondem `404`.

| Método | Path | Quem |
|--------|------|------|
| POST | `/api/payments/pix/{pixChargeId}/simulate-approve` | admin |
| POST | `/api/payments/pix/{pixChargeId}/simulate-expire` | dono da cobrança ou admin — expira na hora uma cobrança `Pending` |

## Agenda de aberturas e multa

| Método | Path | Quem |
|--------|------|------|
| GET | `/api/groups/{groupId}/registration-schedule` | membro |
| PUT | `/api/groups/{groupId}/registration-schedule` | admin — agenda, `autoPromoteWaitlist` e `cancellationFine*` |
| POST | `/api/matches/{id}/open-now` | admin — `{ reason, expectedVersion }` |
| POST | `/api/payments/multas/{fineId}/pix` | dono da multa ou admin |
| GET | `/api/groups/{groupId}/matches/{matchId}/fines` | admin |
| POST | `/api/groups/{groupId}/fines/{fineId}/waive` | admin — `{ reason }` |

`GET /api/groups/{groupId}/my-payments` passa a incluir `fines`. `GET /api/matches/{id}` traz `leaveFineAmount`. `GET /api/groups/{groupId}/season?all=true` devolve todo o histórico (aba Histórico).
