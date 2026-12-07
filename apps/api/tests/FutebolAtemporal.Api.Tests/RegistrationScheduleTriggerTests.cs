using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FutebolAtemporal.Application.Notifications;
using FutebolAtemporal.Domain.Enums;
using FutebolAtemporal.Infrastructure.Persistence;
using FutebolAtemporal.Infrastructure.Services;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Xunit.Sdk;

namespace FutebolAtemporal.Api.Tests;

/// <summary>
/// deploy-custo-zero 1.1: contrato do POST interno chamado pelo Cloud Scheduler.
/// Cobre "Ciclo de aberturas autenticado" e "Aviso automático de lista liberada" da spec registration-openings.
/// O endpoint ainda não existe (tarefa 1.2); as falhas são esperadas e cada assert traz o contrato violado.
/// </summary>
public sealed class RegistrationScheduleTriggerTests : IClassFixture<WebApplicationFactory<Program>>, IAsyncLifetime
{
    private const string AdminPhone = "11999999999";
    private const string RunPath = "/internal/registration-openings/run";
    private const string SecretHeader = "X-Registration-Schedule-Secret";
    private const string TriggerSecret = "segredo-do-agendador-teste-1-1-alta-entropia";

    // Sexta, 04/12/2026 12:00 em São Paulo.
    private static readonly DateTimeOffset Friday = new(2026, 12, 4, 15, 0, 0, TimeSpan.Zero);
    private static readonly DateTimeOffset MonthlyOpens = new(2026, 12, 8, 15, 0, 0, TimeSpan.Zero);

    private readonly TestClock _clock = new(Friday);
    private readonly WebApplicationFactory<Program> _fixture;
    private readonly List<WebApplicationFactory<Program>> _hosts = [];
    private readonly WebApplicationFactory<Program> _host;
    private readonly HttpClient _trigger;

    public RegistrationScheduleTriggerTests(WebApplicationFactory<Program> fixture)
    {
        _fixture = fixture;
        _host = CreateHost(TriggerSecret);
        _trigger = _host.CreateClient();
    }

    [Fact]
    public async Task Valid_secret_runs_the_full_cycle_before_responding_with_the_worker_disabled()
    {
        var (groupId, monthlyUserId) = await ArrangeDueMonthlyOpeningAsync(_host);
        // O worker periódico está desligado e ainda assim nenhuma partida foi materializada.
        Assert.Equal(0, await CountAsync(_host, db => db.Matches.CountAsync(m => m.GroupId == groupId)));

        _clock.Now = MonthlyOpens.AddMinutes(1);
        var response = await SendTriggerAsync(_trigger, TriggerSecret);
        await AssertStatusAsync(response, HttpStatusCode.NoContent,
            "credencial válida executa o ciclo completo e confirma só depois de persistir");

        var snapshot = await WithDbAsync(_host, async db =>
        {
            var match = await db.Matches.SingleAsync(m => m.GroupId == groupId);
            return new
            {
                match.ScheduleLocalDate,
                match.MonthlyOpenNotifiedAt,
                match.CasualOpenNotifiedAt,
                MonthlyNotices = await db.UserNotifications.CountAsync(n => n.MatchId == match.Id
                    && n.UserId == monthlyUserId && n.Category == NotificationCategory.MatchOpen),
                TotalNotices = await db.UserNotifications.CountAsync(n => n.GroupId == groupId)
            };
        });

        Assert.Equal("2026-12-10", snapshot.ScheduleLocalDate);
        Assert.NotNull(snapshot.MonthlyOpenNotifiedAt);
        Assert.Null(snapshot.CasualOpenNotifiedAt);
        // A resposta 204 só pode sair depois de o aviso estar no banco (escala zero, sem dispatcher).
        Assert.Equal(1, snapshot.MonthlyNotices);
        Assert.Equal(1, snapshot.TotalNotices);
    }

    [Fact]
    public async Task Missing_incorrect_or_multiple_secrets_are_rejected_without_side_effects()
    {
        var (groupId, _) = await ArrangeDueMonthlyOpeningAsync(_host);
        _clock.Now = MonthlyOpens.AddMinutes(1);

        var noHeader = await SendTriggerAsync(_trigger, Array.Empty<string>());
        await AssertStatusAsync(noHeader, HttpStatusCode.Unauthorized, "credencial ausente");

        var wrong = await SendTriggerAsync(_trigger, "segredo-errado");
        await AssertStatusAsync(wrong, HttpStatusCode.Unauthorized, "credencial incorreta");

        var duplicated = await SendTriggerAsync(_trigger, TriggerSecret, TriggerSecret);
        await AssertStatusAsync(duplicated, HttpStatusCode.Unauthorized, "credencial duplicada no cabeçalho");

        var empty = await SendTriggerAsync(_trigger, string.Empty);
        await AssertStatusAsync(empty, HttpStatusCode.Unauthorized, "credencial vazia");

        // Nem sessão de admin com cookie nem segredo em query string substituem o cabeçalho dedicado.
        var admin = _host.CreateClient();
        (await TestAuth.LoginAsync(admin, AdminPhone)).EnsureSuccessStatusCode();
        var cookieAndQuery = await admin.SendAsync(NewRequest(HttpMethod.Post, $"{RunPath}?secret={TriggerSecret}"));
        await AssertStatusAsync(cookieAndQuery, HttpStatusCode.Unauthorized, "segredo por cookie ou query string");

        // Rejeição acontece antes de acessar a agenda: nada materializado, nada enfileirado.
        Assert.Equal(0, await CountAsync(_host, db => db.Matches.CountAsync(m => m.GroupId == groupId)));
        Assert.Equal(0, await CountAsync(_host, db => db.UserNotifications.CountAsync(n => n.GroupId == groupId)));
    }

    [Fact]
    public async Task Without_configured_secret_the_integration_answers_404_and_does_not_run()
    {
        var host = CreateHost(triggerSecret: null);
        var (groupId, _) = await ArrangeDueMonthlyOpeningAsync(host);
        _clock.Now = MonthlyOpens.AddMinutes(1);

        var response = await SendTriggerAsync(host.CreateClient(), TriggerSecret);
        await AssertStatusAsync(response, HttpStatusCode.NotFound,
            "integração desligada: RegistrationSchedule:TriggerSecret ausente");

        Assert.Equal(0, await CountAsync(host, db => db.Matches.CountAsync(m => m.GroupId == groupId)));
        Assert.Equal(0, await CountAsync(host, db => db.UserNotifications.CountAsync(n => n.GroupId == groupId)));
    }

    [Theory]
    [InlineData("GET")]
    [InlineData("PUT")]
    [InlineData("DELETE")]
    [InlineData("PATCH")]
    public async Task Only_post_is_accepted_and_other_methods_have_no_side_effects(string method)
    {
        var (groupId, _) = await ArrangeDueMonthlyOpeningAsync(_host);
        _clock.Now = MonthlyOpens.AddMinutes(1);

        var response = await _trigger.SendAsync(NewRequest(new HttpMethod(method), RunPath, TriggerSecret));
        await AssertStatusAsync(response, HttpStatusCode.MethodNotAllowed, $"somente POST {RunPath}");

        Assert.Equal(0, await CountAsync(_host, db => db.Matches.CountAsync(m => m.GroupId == groupId)));
        Assert.Equal(0, await CountAsync(_host, db => db.UserNotifications.CountAsync(n => n.GroupId == groupId)));
    }

    [Fact]
    public async Task Concurrent_authenticated_calls_keep_one_match_and_one_notice_per_member()
    {
        var (groupId, monthlyUserId) = await ArrangeDueMonthlyOpeningAsync(_host);
        _clock.Now = MonthlyOpens.AddMinutes(1);

        var responses = await Task.WhenAll(Enumerable.Range(0, 3)
            .Select(_ => SendTriggerAsync(_trigger, TriggerSecret)));
        foreach (var response in responses)
            await AssertStatusAsync(response, HttpStatusCode.NoContent,
                "reentrega concorrente confirma o resultado persistido");

        var match = await WithDbAsync(_host, db => db.Matches.SingleAsync(m => m.GroupId == groupId));
        Assert.Equal(1, await CountAsync(_host, db => db.Matches.CountAsync(m => m.GroupId == groupId)));
        Assert.NotNull(match.MonthlyOpenNotifiedAt);
        Assert.Equal(1, await CountAsync(_host, db => db.UserNotifications.CountAsync(n => n.MatchId == match.Id
            && n.UserId == monthlyUserId && n.Category == NotificationCategory.MatchOpen)));
        Assert.Equal(1, await CountAsync(_host, db => db.UserNotifications.CountAsync(n => n.GroupId == groupId)));
    }

    [Fact]
    public async Task Injected_persistence_failure_fails_the_call_and_the_retry_stores_the_notice_once()
    {
        var host = CreateHost(TriggerSecret, failFirstNotice: true);
        var (groupId, monthlyUserId) = await ArrangeDueMonthlyOpeningAsync(host);
        _clock.Now = MonthlyOpens.AddMinutes(1);
        var client = host.CreateClient();

        var failed = await SendTriggerAsync(client, TriggerSecret);
        Assert.True((int)failed.StatusCode >= 500,
            "Falha de persistência injetada deve responder falha recuperável (5xx) para o Scheduler tentar de novo; "
            + $"veio {(int)failed.StatusCode} {failed.StatusCode} em POST {RunPath}.");

        Assert.Equal(0, await CountAsync(host, db => db.UserNotifications.CountAsync(n => n.GroupId == groupId)));
        var afterFailure = await WithDbAsync(host, db => db.Matches.FirstOrDefaultAsync(m => m.GroupId == groupId));
        Assert.True(afterFailure is null || afterFailure.MonthlyOpenNotifiedAt is null,
            "O marcador da janela não pode ser gravado quando o aviso falha; a retentativa depende disso.");

        var retried = await SendTriggerAsync(client, TriggerSecret);
        await AssertStatusAsync(retried, HttpStatusCode.NoContent, "retentativa após falha de persistência injetada");

        var match = await WithDbAsync(host, db => db.Matches.SingleAsync(m => m.GroupId == groupId));
        Assert.NotNull(match.MonthlyOpenNotifiedAt);
        Assert.Equal(1, await CountAsync(host, db => db.Matches.CountAsync(m => m.GroupId == groupId)));
        Assert.Equal(1, await CountAsync(host, db => db.UserNotifications.CountAsync(n => n.MatchId == match.Id
            && n.UserId == monthlyUserId && n.Category == NotificationCategory.MatchOpen)));
        Assert.Equal(1, await CountAsync(host, db => db.UserNotifications.CountAsync(n => n.GroupId == groupId)));
    }

    private WebApplicationFactory<Program> CreateHost(string? triggerSecret, bool failFirstNotice = false)
    {
        var clock = _clock;
        var host = _fixture.WithWebHostBuilder(builder =>
        {
            builder.UseSetting("Database:UseSqlite", "true");
            builder.UseSetting("ConnectionStrings:Default", $"Data Source=trigger-{Guid.NewGuid():N}.db");
            builder.UseSetting("Seed:AdminPhone", AdminPhone);
            // Cloud Run: o worker fica desligado e só o POST executa o ciclo.
            builder.UseSetting("RegistrationSchedule:WorkerEnabled", "false");
            if (triggerSecret is not null)
                builder.UseSetting("RegistrationSchedule:TriggerSecret", triggerSecret);

            builder.ConfigureTestServices(services =>
            {
                services.Replace(ServiceDescriptor.Singleton<TimeProvider>(clock));
                if (failFirstNotice)
                {
                    services.AddSingleton(new FaultGate(1));
                    services.RemoveAll<INotificationTriggerService>();
                    services.AddScoped<INotificationTriggerService>(sp => new FaultingNotificationTrigger(
                        sp.GetRequiredService<NotificationService>(), sp.GetRequiredService<FaultGate>()));
                }
            });
        });
        _hosts.Add(host);
        return host;
    }

    private async Task<(Guid GroupId, Guid MonthlyUserId)> ArrangeDueMonthlyOpeningAsync(WebApplicationFactory<Program> host)
    {
        var admin = host.CreateClient();
        (await TestAuth.LoginAsync(admin, AdminPhone)).EnsureSuccessStatusCode();
        var me = await ReadAsync(await admin.GetAsync("/api/auth/me"));
        var groupId = me.GetProperty("memberships")[0].GetProperty("groupId").GetGuid();

        var monthly = host.CreateClient();
        var registered = await ReadAsync(await monthly.PostAsJsonAsync("/api/auth/register", new
        {
            phone = "11977773001", displayName = "Mensalista", password = TestAuth.Password
        }));
        var profileId = registered.GetProperty("playerProfileId").GetGuid();
        Assert.Equal(HttpStatusCode.OK,
            (await admin.PostAsJsonAsync($"/api/groups/{groupId}/memberships", new { playerProfileId = profileId })).StatusCode);
        var monthlyUserId = (await ReadAsync(await monthly.GetAsync("/api/auth/me"))).GetProperty("id").GetGuid();

        var saved = await admin.PutAsJsonAsync($"/api/groups/{groupId}/registration-schedule", Schedule());
        Assert.Equal(HttpStatusCode.OK, saved.StatusCode);

        Assert.Equal(0, await CountAsync(host, db => db.Matches.CountAsync(m => m.GroupId == groupId)));
        Assert.Equal(0, await CountAsync(host, db => db.UserNotifications.CountAsync(n => n.GroupId == groupId)));
        return (groupId, monthlyUserId);
    }

    private static async Task<HttpResponseMessage> SendTriggerAsync(HttpClient client, params string[] secrets)
        => await client.SendAsync(NewRequest(HttpMethod.Post, RunPath, secrets));

    private static HttpRequestMessage NewRequest(HttpMethod method, string path, params string[] secrets)
    {
        var request = new HttpRequestMessage(method, path);
        if (secrets.Length > 0)
            request.Headers.TryAddWithoutValidation(SecretHeader, secrets);
        return request;
    }

    private static async Task AssertStatusAsync(HttpResponseMessage response, HttpStatusCode expected, string contract)
    {
        if (response.StatusCode == expected) return;
        var body = await response.Content.ReadAsStringAsync();
        throw new XunitException(
            $"Contrato deploy-custo-zero/registration-openings: POST {RunPath} deveria responder "
            + $"{(int)expected} {expected} ({contract}), mas respondeu {(int)response.StatusCode} {response.StatusCode}. "
            + $"Enquanto o endpoint de 1.2 não existir esta falha é esperada. Corpo: {body}");
    }

    private static async Task<int> CountAsync(WebApplicationFactory<Program> host, Func<AppDbContext, Task<int>> query)
        => await WithDbAsync(host, query);

    private static async Task<T> WithDbAsync<T>(WebApplicationFactory<Program> host, Func<AppDbContext, Task<T>> query)
    {
        await using var scope = host.Services.CreateAsyncScope();
        return await query(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }

    private static object Schedule() => new
    {
        enabled = true, matchDay = 4, matchTime = "20:00", location = "Arena Pombal", title = "Pelada de quinta",
        playerLimit = 14, monthlyOpenDay = 2, monthlyOpenTime = "12:00", casualOpenDay = 3, casualOpenTime = "12:00",
        autoPromoteWaitlist = true,
    };

    private static async Task<JsonElement> ReadAsync(HttpResponseMessage response)
    {
        if (!response.IsSuccessStatusCode)
            throw new InvalidOperationException($"{(int)response.StatusCode}: {await response.Content.ReadAsStringAsync()}");
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    public Task InitializeAsync() => Task.CompletedTask;

    public async Task DisposeAsync()
    {
        _trigger.Dispose();
        foreach (var host in _hosts.Distinct())
            await host.DisposeAsync();
    }

    private sealed class TestClock(DateTimeOffset now) : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = now;
        public override DateTimeOffset GetUtcNow() => Now;
    }

    /// <summary>Libera uma falha e depois deixa o gatilho real gravar, simulando a retentativa após erro.</summary>
    private sealed class FaultGate(int failures)
    {
        private int _remaining = failures;

        public bool TryFail()
        {
            while (true)
            {
                var current = Volatile.Read(ref _remaining);
                if (current <= 0) return false;
                if (Interlocked.CompareExchange(ref _remaining, current - 1, current) == current) return true;
            }
        }
    }

    private sealed class FaultingNotificationTrigger(NotificationService inner, FaultGate gate) : INotificationTriggerService
    {
        public Task EnqueueMatchOpenAsync(Guid groupId, Guid matchId, Guid actorUserId, CancellationToken ct = default)
            => inner.EnqueueMatchOpenAsync(groupId, matchId, actorUserId, ct);

        public Task EnqueueScheduledMatchOpenAsync(Guid groupId, Guid matchId, IReadOnlyList<Guid> recipientUserIds, string window, CancellationToken ct = default)
        {
            if (gate.TryFail())
                throw new InvalidOperationException("Falha de persistência injetada pelo teste antes de gravar o aviso da janela.");
            return inner.EnqueueScheduledMatchOpenAsync(groupId, matchId, recipientUserIds, window, ct);
        }

        public Task EnqueueWaitlistPromotedAsync(Guid groupId, Guid matchId,
            IReadOnlyList<(Guid RegistrationId, Guid PlayerProfileId, DateTimeOffset ConfirmedAt)> promoted, CancellationToken ct = default)
            => inner.EnqueueWaitlistPromotedAsync(groupId, matchId, promoted, ct);

        public Task EnqueueDrawPublishedAsync(Guid groupId, Guid matchId, Guid drawId, DateTimeOffset confirmedAt,
            IReadOnlyList<(Guid PlayerProfileId, string TeamColor)> assignments, CancellationToken ct = default)
            => inner.EnqueueDrawPublishedAsync(groupId, matchId, drawId, confirmedAt, assignments, ct);

        public Task EnqueueMatchCompletedAsync(Guid groupId, Guid matchId, IReadOnlyList<Guid> participantProfileIds, CancellationToken ct = default)
            => inner.EnqueueMatchCompletedAsync(groupId, matchId, participantProfileIds, ct);

        public void SignalDispatcher() => inner.SignalDispatcher();
    }
}
