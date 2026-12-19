# Tasks — cold-load-lento-primeiro-acesso

- [ ] 1. [worker] Criar endpoint aditivo `GET /api/home/bootstrap` na API reutilizando os serviços existentes (`IAuthService`, `IGroupQueryService`, `IMatchService`, `IPixPaymentService`, `IRoundResultService`, `IStatsService`, notificações) com testes de integração cobrindo autenticado com grupo, autenticado sem grupo (404 de grupo -> `group: null`), e anônimo (401).
  - ALVOS: `apps/api/src/FutebolAtemporal.Api/Controllers/BootstrapController.cs`, `apps/api/tests/FutebolAtemporal.Api.Tests/BootstrapApiTests.cs`
  - DEPENDE DE: nenhuma
  - VALIDADOR: `dotnet test apps/api/FutebolAtemporal.slnx`

- [ ] 2. [worker] Integrar `GET /api/home/bootstrap` no frontend com disparo pre-hydration no `RootLayout`, hidratação do cache SWR em `lib/api.ts` e `lib/useSession.tsx` (com fallback para 404, sem `clearApiCache()` na 1ª sessão da aba e mantendo snapshot após 60 s para revalidar em segundo plano), e `preload: false` nas fontes `marker` e `mono` em `layout.tsx`, com testes unitários.
  - ALVOS: `apps/web/src/app/layout.tsx`, `apps/web/src/lib/api.ts`, `apps/web/src/lib/useSession.tsx`, `apps/web/src/lib/api.cache.test.ts`, `apps/web/src/lib/useSession.test.ts`, `apps/web/src/components/notifications/NotificationBell.tsx`
  - DEPENDE DE: 1
  - VALIDADOR: `npm --prefix apps/web run lint && npm --prefix apps/web run typecheck && npm --prefix apps/web run test && npm --prefix apps/web run build`
