using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FutebolAtemporal.Application.Matches;
using FutebolAtemporal.Application.Notifications;
using FutebolAtemporal.Domain.Entities;
using FutebolAtemporal.Domain.Enums;
using FutebolAtemporal.Domain.Services;
using FutebolAtemporal.Infrastructure.Persistence;
using FutebolAtemporal.Infrastructure.Services;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Http;

namespace FutebolAtemporal.Api.Tests;

/// <summary>
/// deploy-custo-zero, rodada 1 (API): regressões dos achados de agenda/Scheduler.
///
/// - O cron UTC de cinco campos não tem ano: um alvo que vence enquanto a chamada externa acontece não pode
///   ser armado (cairia no mesmo dia/mês do ano seguinte). A reconciliação reprojeta, rearma e, se o relógio
///   continuar avançando, deixa a pendência explícita.
/// - A pendência deixou de morar no SettingsJson dos grupos: marcar/limpar não reescreve a agenda nem as
///   preferências de nenhum grupo, e um banco legado importa a pendência antiga pela migração.
/// - Aviso vencido convive com a concorrência de Match.Version: releitura e tentativa limitada, sem duplicar;
///   agenda legada inválida de um grupo não interrompe os demais nem os avisos já persistidos.
/// - Depois do commit, o sinal de recuperação é durável antes do I/O e não depende da conexão do cliente;
///   cada marcação incrementa uma geração atômica e a reconciliação antiga não limpa a pendência de uma
///   agenda confirmada no meio do caminho.
/// </summary>
public sealed class RegistrationScheduleRecoveryTests : IClassFixture<WebApplicationFactory<Program>>, IAsyncLifetime
{
    private readonly WebApplicationFactory<Program> _fixture;
    private readonly List<WebApplicationFactory<Program>> _hosts = [];

    public RegistrationScheduleRecoveryTests(WebApplicationFactory<Program> fixture) => _fixture = fixture;

    [Fact]
    public async Task Target_that_expires_during_the_external_call_is_rearmed_to_a_future_recovery_fire()
    {
        var clock = new SchedulerTestClock(SchedulerContractDefaults.Friday);
        var scheduler = new SchedulerStub();
        var host = CreateHost(scheduler, clock);
        var (admin, groupId) = await AdminAsync(host);

        // A primeira chamada externa (GET) avança o relógio um minuto além da janela: armar o cron antigo
        // faria o Scheduler só casar de novo no mesmo dia/mês do ano seguinte.
        var calls = 0;
        scheduler.OnCall = () =>
        {
            if (Interlocked.Increment(ref calls) == 1)
                clock.Now = SchedulerContractDefaults.MonthlyOpens.AddMinutes(1);
        };

        var saved = await SchedulerHttp.ReadAsync(
            await admin.PutAsJsonAsync(Route(groupId), SchedulerContractDefaults.Schedule()));

        SchedulerAssertions.SyncPending(saved, pending: false, "rearmar depois de a janela vencer durante o I/O");
        var update = RequireLastUpdate(scheduler, "rearmar depois de a janela vencer durante o I/O");
        SchedulerAssertions.OnlySchedule(update);
        // Janela vencida vira disparo de recuperação no próximo minuto; nunca o cron da janela já vencida.
        SchedulerContractDefaults.AssertCron(
            SchedulerContractDefaults.CronFor(SchedulerContractDefaults.MonthlyOpens.AddMinutes(2)),
            scheduler.LastSchedule,
            "a janela de recuperação depois de o relógio avançar durante o GET");
        Assert.DoesNotContain(scheduler.Updates,
            call => string.Equals(ParseSchedule(call.Body), SchedulerContractDefaults.CronFor(SchedulerContractDefaults.MonthlyOpens),
                StringComparison.Ordinal));
    }

    [Fact]
    public async Task Clock_advancing_on_every_call_leaves_an_explicit_pending_and_never_arms_the_past()
    {
        var clock = new SchedulerTestClock(SchedulerContractDefaults.Friday);
        var scheduler = new SchedulerStub();
        var host = CreateHost(scheduler, clock);
        var (admin, groupId) = await AdminAsync(host);

        var advanced = 0;
        scheduler.OnCall = () =>
        {
            // Cada chamada externa encontra o relógio 2 minutos depois do alvo recém-projetado.
            advanced++;
            clock.Now = SchedulerContractDefaults.MonthlyOpens.AddMinutes(2 * advanced);
        };

        var saved = await SchedulerHttp.ReadAsync(
            await admin.PutAsJsonAsync(Route(groupId), SchedulerContractDefaults.Schedule()));

        SchedulerAssertions.SyncPending(saved, pending: true, "relógio avançando em todas as tentativas");
        Assert.Empty(scheduler.Updates);

        var reread = await SchedulerHttp.ReadAsync(await admin.GetAsync(Route(groupId)));
        SchedulerAssertions.SyncPending(reread, pending: true, "pendência explícita depois das tentativas limitadas");

        Assert.True(await WithDbAsync(host, db => db.RegistrationScheduleSyncStates
            .Where(state => state.Id == RegistrationScheduleSyncState.SingletonId)
            .Select(state => state.Pending)
            .SingleAsync()));
    }

    [Fact]
    public async Task Manual_match_creation_reconciles_the_job_immediately()
    {
        var clock = new SchedulerTestClock(SchedulerContractDefaults.Friday);
        var scheduler = new SchedulerStub();
        var host = CreateHost(scheduler, clock);
        var (admin, groupId) = await AdminAsync(host);
        await SaveAsync(admin, groupId, SchedulerContractDefaults.Schedule());
        scheduler.ClearCalls();

        var created = await admin.PostAsJsonAsync("/api/matches", new
        {
            groupId,
            title = "Pelada manual",
            startsAt = SchedulerContractDefaults.NextKickoff.AddDays(1),
            location = "Arena Pombal",
            playerLimit = 14,
            openRegistrations = true,
        });
        Assert.Equal(HttpStatusCode.OK, created.StatusCode);
        await created.Content.ReadAsStringAsync();

        // A partida manual (sem data da agenda) bloqueia a materialização da próxima ocorrência: o job
        // precisa ser pausado agora, sem esperar o próximo ciclo.
        Assert.NotEmpty(scheduler.Pauses);
        Assert.Empty(scheduler.Updates);
    }

    [Fact]
    public async Task Closing_registrations_reconciles_the_job_immediately()
    {
        var clock = new SchedulerTestClock(SchedulerContractDefaults.Friday);
        var scheduler = new SchedulerStub();
        var host = CreateHost(scheduler, clock);
        var (admin, groupId) = await AdminAsync(host);
        await SaveAsync(admin, groupId, SchedulerContractDefaults.Schedule());
        var upcoming = await SchedulerHttp.ReadAsync(await admin.GetAsync($"/api/matches/upcoming?groupId={groupId}"));
        var matchId = upcoming.GetProperty("match").GetProperty("id").GetGuid();
        scheduler.ClearCalls();

        var closed = await admin.PostAsJsonAsync($"/api/matches/{matchId}/transition", new { status = "RegistrationClosed" });
        Assert.Equal(HttpStatusCode.OK, closed.StatusCode);
        await closed.Content.ReadAsStringAsync();

        // Sem janelas pendentes e com partida aberta, não há alvo: o fechamento precisa refletir no job.
        Assert.NotEmpty(scheduler.Pauses);
        Assert.Empty(scheduler.Updates);
    }

    [Fact]
    public async Task Marking_pending_does_not_rewrite_the_settings_of_other_groups()
    {
        var clock = new SchedulerTestClock(SchedulerContractDefaults.Friday);
        var scheduler = new SchedulerStub();
        var host = CreateHost(scheduler, clock);
        var (admin, groupId) = await AdminAsync(host);

        // Grupo vizinho com uma chave que só existe no JSON (o round-trip pelo GroupSettings a descartaria).
        var neighbourId = await AddGroupAsync(host,
            """{"DefaultPlayerLimit":14,"TeamCount":2,"customMarker":"keep-me"}""");

        scheduler.FailNextUpdates(1);
        var failed = await SchedulerHttp.ReadAsync(
            await admin.PutAsJsonAsync(Route(groupId), SchedulerContractDefaults.Schedule()));
        SchedulerAssertions.SyncPending(failed, pending: true, "marcar a pendência sem reescrever as configurações");

        var settings = await WithDbAsync(host, db => db.FootballGroups.AsNoTracking()
            .ToDictionaryAsync(group => group.Id, group => group.SettingsJson));
        Assert.Contains("keep-me", settings[neighbourId], StringComparison.Ordinal);
        Assert.DoesNotContain("SchedulerSync", settings[neighbourId], StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("SchedulerSync", settings[groupId], StringComparison.OrdinalIgnoreCase);

        var state = await WithDbAsync(host, db => db.RegistrationScheduleSyncStates.AsNoTracking()
            .SingleAsync(item => item.Id == RegistrationScheduleSyncState.SingletonId));
        Assert.True(state.Pending);
        Assert.Equal(SchedulerContractDefaults.PendingCode, state.Code);
    }

    [Fact]
    public async Task Concurrent_settings_write_survives_a_pending_mark_that_waits_on_the_network()
    {
        var clock = new SchedulerTestClock(SchedulerContractDefaults.Friday);
        var scheduler = new SchedulerStub(holdFirstUpdateUntilReleased: true);
        var host = CreateHost(scheduler, clock);
        var (admin, groupId) = await AdminAsync(host);
        var neighbourId = await AddGroupAsync(host, """{"DefaultPlayerLimit":14,"customMarker":"before"}""");

        var saving = admin.PutAsJsonAsync(Route(groupId), SchedulerContractDefaults.Schedule());
        await scheduler.WaitForFirstUpdateAsync(TimeSpan.FromSeconds(15));

        // Enquanto a confirmação externa está retida, outro escritor grava preferências do grupo vizinho.
        await WithDbActionAsync(host, async db =>
        {
            var neighbour = await db.FootballGroups.SingleAsync(group => group.Id == neighbourId);
            neighbour.SettingsJson = """{"DefaultPlayerLimit":14,"customMarker":"after"}""";
            await db.SaveChangesAsync();
        });

        scheduler.ReleaseFirstUpdate();
        var saved = await SchedulerHttp.ReadAsync(await saving);
        SchedulerAssertions.SyncPending(saved, pending: false, "limpar a pendência sem reescrever as configurações");

        var neighbourJson = await WithDbAsync(host, db => db.FootballGroups.AsNoTracking()
            .Where(group => group.Id == neighbourId)
            .Select(group => group.SettingsJson)
            .SingleAsync());
        Assert.Contains("after", neighbourJson, StringComparison.Ordinal);
        Assert.DoesNotContain("before", neighbourJson, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Notice_survives_a_concurrent_match_version_change_without_duplicating()
    {
        var clock = new SchedulerTestClock(SchedulerContractDefaults.Friday);
        var scheduler = new SchedulerStub();
        var host = CreateHost(scheduler, clock, services =>
        {
            services.RemoveAll<INotificationTriggerService>();
            services.AddScoped<INotificationTriggerService>(provider => new VersionBumpOnNotice(
                provider.GetRequiredService<NotificationService>(),
                provider.GetRequiredService<IServiceScopeFactory>(),
                bumps: 1));
        });
        var (admin, groupId) = await AdminAsync(host);
        await SaveAsync(admin, groupId, SchedulerContractDefaults.Schedule());
        await SchedulerHttp.ReadAsync(await admin.GetAsync($"/api/matches/upcoming?groupId={groupId}"));
        var (_, userId) = await RegisterMemberAsync(host, admin, groupId, "11977774001");

        clock.Now = SchedulerContractDefaults.CasualOpens.AddMinutes(1);
        await RunCycleAsync(host);

        var snapshot = await WithDbAsync(host, async db =>
        {
            var match = await db.Matches.SingleAsync(item => item.GroupId == groupId);
            return new
            {
                match.MonthlyOpenNotifiedAt,
                match.CasualOpenNotifiedAt,
                Notices = await db.UserNotifications.CountAsync(notice =>
                    notice.MatchId == match.Id && notice.UserId == userId),
            };
        });

        Assert.NotNull(snapshot.MonthlyOpenNotifiedAt);
        Assert.NotNull(snapshot.CasualOpenNotifiedAt);
        Assert.Equal(1, snapshot.Notices);
    }

    [Fact]
    public async Task Exhausted_notice_retry_after_a_confirmed_window_edit_rearms_and_reports_recoverable()
    {
        var clock = new SchedulerTestClock(SchedulerContractDefaults.Friday);
        var scheduler = new SchedulerStub();
        var host = CreateHost(scheduler, clock, services =>
        {
            services.RemoveAll<INotificationTriggerService>();
            services.AddScoped<INotificationTriggerService>(provider => new VersionBumpOnNotice(
                provider.GetRequiredService<NotificationService>(),
                provider.GetRequiredService<IServiceScopeFactory>(),
                bumps: int.MaxValue));
        });
        var (admin, groupId) = await AdminAsync(host);
        await SaveAsync(admin, groupId, SchedulerContractDefaults.Schedule());
        var upcoming = await SchedulerHttp.ReadAsync(await admin.GetAsync($"/api/matches/upcoming?groupId={groupId}"));
        var matchId = upcoming.GetProperty("match").GetProperty("id").GetGuid();
        var version = upcoming.GetProperty("version").GetInt32();

        clock.Now = SchedulerContractDefaults.CasualOpens.AddMinutes(1);
        var now = clock.Now;
        var edit = await admin.PutAsJsonAsync($"/api/matches/{matchId}/registration-windows", new
        {
            monthlyOpensAt = now.AddMinutes(-2).ToString("O"),
            casualOpensAt = now.AddMinutes(-1).ToString("O"),
            expectedVersion = version,
            reason = "Janela vencida pelo admin",
        });

        // A edição já está confirmada, mas o aviso não pôde ser gravado: a resposta é recuperável...
        Assert.Equal(HttpStatusCode.ServiceUnavailable, edit.StatusCode);
        var body = await edit.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(RegistrationScheduleService.RegistrationOpeningsPendingCode, body.GetProperty("code").GetString());

        // ... a janela confirmada permanece e o job foi rearmado para a recuperação no próximo minuto.
        var persisted = await WithDbAsync(host, db => db.Matches.AsNoTracking()
            .Where(match => match.Id == matchId)
            .Select(match => new { match.MonthlyOpenNotifiedAt, match.MonthlyRegistrationOpensAt })
            .SingleAsync());
        Assert.Null(persisted.MonthlyOpenNotifiedAt);
        Assert.Equal(now.AddMinutes(-2), persisted.MonthlyRegistrationOpensAt);
        SchedulerContractDefaults.AssertCron(
            SchedulerContractDefaults.CronFor(now.AddMinutes(1)),
            scheduler.LastSchedule,
            "o rearme de recuperação depois de a edição de janela ser confirmada");
    }

    [Fact]
    public async Task Invalid_legacy_schedule_of_one_group_does_not_block_other_groups_or_persisted_notices()
    {
        var clock = new SchedulerTestClock(SchedulerContractDefaults.Friday);
        var scheduler = new SchedulerStub();
        var host = CreateHost(scheduler, clock);
        var (admin, groupId) = await AdminAsync(host);

        // Grupo com agenda legada inválida ("9:00") e um aviso já persistido (janela mensal vencida).
        var invalidSettings = new GroupSettings
        {
            RegistrationSchedule = new RegistrationScheduleSettings
            {
                Enabled = true,
                MatchDay = DayOfWeek.Thursday,
                MatchTime = "20:00",
                Location = "Arena Legada",
                PlayerLimit = 14,
                MonthlyOpenDay = DayOfWeek.Tuesday,
                MonthlyOpenTime = "12:00",
                CasualOpenDay = DayOfWeek.Wednesday,
                CasualOpenTime = "9:00",
            },
        };
        var legacyGroupId = await AddGroupAsync(host, invalidSettings.ToJson());
        var legacyMatchId = await AddMatchAsync(host, legacyGroupId, SchedulerContractDefaults.Friday.AddHours(-1));
        // Grupo válido com agenda ativa: é ele que precisa materializar mesmo com a agenda legada inválida vizinha.
        await SaveAsync(admin, groupId, SchedulerContractDefaults.Schedule());

        await RunCycleAsync(host);

        // O grupo válido foi materializado e o aviso já persistido foi marcado sem interrupção.
        Assert.Equal(1, await WithDbAsync(host, db =>
            db.Matches.CountAsync(match => match.GroupId == groupId)));
        Assert.NotNull(await WithDbAsync(host, db => db.Matches.AsNoTracking()
            .Where(match => match.Id == legacyMatchId)
            .Select(match => match.MonthlyOpenNotifiedAt)
            .SingleAsync()));
    }

    [Fact]
    public async Task Pending_signal_is_durable_before_the_external_call()
    {
        var clock = new SchedulerTestClock(SchedulerContractDefaults.Friday);
        var scheduler = new SchedulerStub(holdFirstUpdateUntilReleased: true);
        var host = CreateHost(scheduler, clock);
        var (admin, groupId) = await AdminAsync(host);

        using var abort = new CancellationTokenSource();
        var saving = admin.PutAsJsonAsync(Route(groupId), SchedulerContractDefaults.Schedule(), abort.Token);
        await scheduler.WaitForFirstUpdateAsync(TimeSpan.FromSeconds(15));

        // Com o PATCH retido (I/O em andamento), a pendência já está gravada: uma queda do processo ou o
        // cancelamento do cliente não apaga o sinal de recuperação.
        Assert.True(await WithDbAsync(host, db => db.RegistrationScheduleSyncStates
            .Where(state => state.Id == RegistrationScheduleSyncState.SingletonId)
            .Select(state => state.Pending)
            .SingleAsync()));

        abort.Cancel();
        scheduler.ReleaseFirstUpdate();
        try
        {
            await saving;
        }
        catch (OperationCanceledException)
        {
        }
        catch (HttpRequestException)
        {
        }

        await WaitForPendingClearedAsync(host);
        var saved = await SchedulerHttp.ReadAsync(await admin.GetAsync(Route(groupId)));
        Assert.Equal("12:00", saved.GetProperty("monthlyOpenTime").GetString());
    }

    [Fact]
    public async Task In_flight_reconciliation_does_not_clear_the_pending_marked_by_a_newer_schedule()
    {
        var clock = new SchedulerTestClock(SchedulerContractDefaults.Friday);
        var scheduler = new SchedulerStub(holdFirstUpdateUntilReleased: true);
        var host = CreateHost(scheduler, clock);
        var (admin, groupId) = await AdminAsync(host);

        // A: primeira agenda (12:00) entra na reconciliação e fica retida no PATCH.
        var savingA = admin.PutAsJsonAsync(Route(groupId), SchedulerContractDefaults.Schedule(monthlyTime: "12:00"));
        await scheduler.WaitForFirstUpdateAsync(TimeSpan.FromSeconds(15));

        // B: confirma a agenda nova (13:00) e marca a pendência antes de esperar a trava de A.
        await WithDbActionAsync(host, async db =>
        {
            var group = await db.FootballGroups.SingleAsync(item => item.Id == groupId);
            var settings = GroupSettings.Parse(group.SettingsJson);
            settings.RegistrationSchedule!.MonthlyOpenTime = "13:00";
            group.SettingsJson = settings.ToJson();
            await db.SaveChangesAsync();
        });

        var generationBeforeB = await ReadGenerationAsync(host);
        await using var scopeB = host.Services.CreateAsyncScope();
        var synchronizerB = scopeB.ServiceProvider
            .GetRequiredService<IRegistrationScheduleSchedulerSynchronizer>();
        using var cancelB = new CancellationTokenSource();
        var reconcileB = synchronizerB.ReconcileAsync(cancelB.Token);
        // A marcação de B já foi gravada (geração nova) e B está esperando a vez; só então cancela.
        await WaitForGenerationAsync(host, generationBeforeB + 1);
        cancelB.Cancel();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => reconcileB);

        // A termina depois do cancelamento de B: não pode limpar a pendência da geração mais nova.
        scheduler.ReleaseFirstUpdate();
        var responseA = await SchedulerHttp.ReadAsync(await savingA);
        SchedulerAssertions.SyncPending(responseA, pending: true,
            "reconciliação antiga não limpa a pendência de uma agenda nova");
        Assert.True(await PendingInDbAsync(host));

        // A próxima execução reaplica a agenda confirmada (13:00) e só então limpa a pendência.
        await RunCycleAsync(host);
        Assert.False(await PendingInDbAsync(host));
        SchedulerContractDefaults.AssertCron(
            SchedulerContractDefaults.CronFor(SchedulerContractDefaults.MonthlyOpens.AddHours(1)),
            scheduler.LastSchedule,
            "a agenda confirmada por B depois da reconciliação antiga");
    }

    /// <summary>
    /// Achado baixo da rodada 2: criar o sorteio fecha as inscrições de uma partida aberta. A mudança de
    /// elegibilidade é confirmada no commit e o job precisa pausar na hora, sem esperar o próximo ciclo.
    /// </summary>
    [Fact]
    public async Task Draw_creation_closes_registrations_and_reconciles_the_job_immediately()
    {
        var clock = new SchedulerTestClock(SchedulerContractDefaults.Friday);
        var scheduler = new SchedulerStub();
        var host = CreateHost(scheduler, clock);
        var (admin, groupId) = await AdminAsync(host);
        await SaveAsync(admin, groupId, SchedulerContractDefaults.Schedule());
        // Depois das duas janelas: a partida materializada já nasce com a lista liberada para os jogadores.
        clock.Now = SchedulerContractDefaults.CasualOpens.AddMinutes(1);
        var matchId = await PrepareDrawAsync(host, admin, groupId);
        scheduler.ClearCalls();

        var created = await admin.PostAsJsonAsync($"/api/matches/{matchId}/draw", new { seed = "agenda" });
        Assert.Equal(HttpStatusCode.OK, created.StatusCode);
        await created.Content.ReadAsStringAsync();

        // Sem janela elegível (lista encerrada), o job precisa ser pausado imediatamente.
        Assert.NotEmpty(scheduler.Pauses);
        Assert.Empty(scheduler.Updates);
    }

    /// <summary>
    /// Confirmar um sorteio que ainda encontra a lista aberta fecha e sorteia a partida no mesmo commit.
    /// A reconciliação só acontece quando há mudança de elegibilidade: a confirmação repetida é idempotente
    /// e não chama o Scheduler.
    /// </summary>
    [Fact]
    public async Task Draw_confirmation_reconciles_only_when_it_closes_open_registrations()
    {
        var clock = new SchedulerTestClock(SchedulerContractDefaults.Friday);
        var scheduler = new SchedulerStub();
        var host = CreateHost(scheduler, clock);
        var (admin, groupId) = await AdminAsync(host);
        await SaveAsync(admin, groupId, SchedulerContractDefaults.Schedule());
        clock.Now = SchedulerContractDefaults.CasualOpens.AddMinutes(1);
        var matchId = await PrepareDrawAsync(host, admin, groupId);

        var draw = await SchedulerHttp.ReadAsync(
            await admin.PostAsJsonAsync($"/api/matches/{matchId}/draw", new { seed = "confirmacao" }));
        var drawId = draw.GetProperty("id").GetGuid();

        // Reabre a lista: a confirmação volta a fechar (RegistrationOpen -> RegistrationClosed -> Drawn).
        var reopened = await admin.PostAsJsonAsync($"/api/matches/{matchId}/transition", new { status = "RegistrationOpen" });
        Assert.Equal(HttpStatusCode.OK, reopened.StatusCode);
        await reopened.Content.ReadAsStringAsync();
        scheduler.ClearCalls();

        var confirmed = await admin.PostAsync($"/api/matches/{matchId}/draw/{drawId}/confirm", null);
        Assert.Equal(HttpStatusCode.OK, confirmed.StatusCode);
        await confirmed.Content.ReadAsStringAsync();
        Assert.NotEmpty(scheduler.Pauses);
        Assert.Empty(scheduler.Updates);

        // Confirmação repetida: nada mudou, nenhuma chamada externa.
        scheduler.ClearCalls();
        var again = await admin.PostAsync($"/api/matches/{matchId}/draw/{drawId}/confirm", null);
        Assert.Equal(HttpStatusCode.OK, again.StatusCode);
        await again.Content.ReadAsStringAsync();
        Assert.Empty(scheduler.Calls);
    }

    /// <summary>
    /// Achado médio da rodada 2: se a materialização da ocorrência seguinte falhar depois do commit, o
    /// rearme do job não pode ser pulado. O prazo é interno e o cliente não dita o pós-commit.
    /// </summary>
    [Fact]
    public async Task Failed_materialization_after_commit_still_rearms_the_job()
    {
        var clock = new SchedulerTestClock(SchedulerContractDefaults.Friday);
        var scheduler = new SchedulerStub();
        var host = CreateHost(scheduler, clock, services =>
        {
            services.RemoveAll<IRegistrationScheduleService>();
            services.AddScoped<IRegistrationScheduleService>(provider =>
                new FailingMaterialization(
                    ActivatorUtilities.CreateInstance<RegistrationScheduleService>(provider)));
        });
        var (admin, groupId) = await AdminAsync(host);
        await SaveAsync(admin, groupId, SchedulerContractDefaults.Schedule());
        var matchId = await AddMatchAsync(host, groupId, SchedulerContractDefaults.CasualOpens.AddHours(1));
        // Muda a agenda sem reconciliar: o alvo depois do cancelamento fica diferente do cron atual,
        // então o rearme deixa um PATCH observável mesmo com o relógio parado.
        await WithDbActionAsync(host, async db =>
        {
            var group = await db.FootballGroups.SingleAsync(item => item.Id == groupId);
            var settings = GroupSettings.Parse(group.SettingsJson);
            settings.RegistrationSchedule!.MonthlyOpenTime = "12:30";
            group.SettingsJson = settings.ToJson();
            await db.SaveChangesAsync();
        });
        scheduler.ClearCalls();

        var cancelled = await admin.PostAsJsonAsync($"/api/matches/{matchId}/transition", new { status = "Cancelled" });
        Assert.Equal(HttpStatusCode.OK, cancelled.StatusCode);
        await cancelled.Content.ReadAsStringAsync();

        // A partida de 10/12 já persistida é pulada pela política: o próximo disparo é a janela mensal
        // da ocorrência seguinte (15/12), com o horário alterado para 12:30.
        SchedulerContractDefaults.AssertCron(
            SchedulerContractDefaults.CronFor(SchedulerContractDefaults.FollowingMonthOpens.AddMinutes(30)),
            scheduler.LastSchedule,
            "o rearme mesmo com a materialização da ocorrência seguinte falhando");
    }

    private static async Task<Guid> PrepareDrawAsync(
        WebApplicationFactory<Program> host, HttpClient admin, Guid groupId)
    {
        var upcoming = await SchedulerHttp.ReadAsync(
            await admin.GetAsync($"/api/matches/upcoming?groupId={groupId}"));
        var matchId = upcoming.GetProperty("match").GetProperty("id").GetGuid();
        (await admin.PostAsync($"/api/matches/{matchId}/join", null)).EnsureSuccessStatusCode();

        foreach (var phone in new[] { "11977775001", "11977775002" })
        {
            var client = host.CreateClient();
            var registered = await SchedulerHttp.ReadAsync(await client.PostAsJsonAsync("/api/auth/register", new
            {
                phone,
                displayName = $"Jogador {phone[^1]}",
                password = TestAuth.Password,
            }));
            var profileId = registered.GetProperty("playerProfileId").GetGuid();
            (await admin.PostAsJsonAsync($"/api/groups/{groupId}/memberships", new { playerProfileId = profileId }))
                .EnsureSuccessStatusCode();
            (await client.PostAsync($"/api/matches/{matchId}/join", null)).EnsureSuccessStatusCode();
        }

        return matchId;
    }

    private static string Route(Guid groupId) => $"/api/groups/{groupId}/registration-schedule";

    private WebApplicationFactory<Program> CreateHost(
        SchedulerStub scheduler,
        TimeProvider clock,
        Action<IServiceCollection>? configure = null)
    {
        var host = _fixture.WithWebHostBuilder(builder =>
        {
            builder.UseSetting("Database:UseSqlite", "true");
            builder.UseSetting("ConnectionStrings:Default", $"Data Source=recovery-{Guid.NewGuid():N}.db");
            builder.UseSetting("Seed:AdminPhone", SchedulerContractDefaults.AdminPhone);
            builder.UseSetting("RegistrationSchedule:WorkerEnabled", "false");
            SchedulerContractDefaults.Apply(builder);
            builder.ConfigureTestServices(services =>
            {
                services.Replace(ServiceDescriptor.Singleton<TimeProvider>(clock));
                services.AddSingleton<IHttpMessageHandlerBuilderFilter>(new SchedulerHandlerFilter(scheduler));
                configure?.Invoke(services);
            });
        });
        _hosts.Add(host);
        return host;
    }

    private static async Task<(HttpClient Admin, Guid GroupId)> AdminAsync(WebApplicationFactory<Program> host)
    {
        var admin = host.CreateClient();
        (await TestAuth.LoginAsync(admin, SchedulerContractDefaults.AdminPhone)).EnsureSuccessStatusCode();
        var me = await SchedulerHttp.ReadAsync(await admin.GetAsync("/api/auth/me"));
        return (admin, me.GetProperty("memberships")[0].GetProperty("groupId").GetGuid());
    }

    private static async Task SaveAsync(HttpClient admin, Guid groupId, object schedule)
        => await SchedulerHttp.ReadAsync(await admin.PutAsJsonAsync(Route(groupId), schedule));

    private static async Task RunCycleAsync(WebApplicationFactory<Program> host)
    {
        using var client = host.CreateClient();
        var response = await SchedulerHttp.SendTriggerAsync(client);
        await SchedulerHttp.AssertNoContentAsync(response);
    }

    private static async Task<(HttpClient Client, Guid UserId)> RegisterMemberAsync(
        WebApplicationFactory<Program> host, HttpClient admin, Guid groupId, string phone)
    {
        var client = host.CreateClient();
        var registered = await SchedulerHttp.ReadAsync(await client.PostAsJsonAsync("/api/auth/register", new
        {
            phone,
            displayName = "Mensalista",
            password = TestAuth.Password,
        }));
        var profileId = registered.GetProperty("playerProfileId").GetGuid();
        (await admin.PostAsJsonAsync($"/api/groups/{groupId}/memberships", new { playerProfileId = profileId }))
            .EnsureSuccessStatusCode();
        var userId = (await SchedulerHttp.ReadAsync(await client.GetAsync("/api/auth/me")))
            .GetProperty("id").GetGuid();
        return (client, userId);
    }

    private static async Task<Guid> AddGroupAsync(WebApplicationFactory<Program> host, string settingsJson)
    {
        var groupId = Guid.NewGuid();
        await WithDbActionAsync(host, async db =>
        {
            db.FootballGroups.Add(new FootballGroup
            {
                Id = groupId,
                Name = $"Grupo {groupId:N}",
                Slug = $"grupo-{groupId:N}",
                TimeZoneId = "America/Sao_Paulo",
                SettingsJson = settingsJson,
            });
            await db.SaveChangesAsync();
        });
        return groupId;
    }

    private static async Task<Guid> AddMatchAsync(
        WebApplicationFactory<Program> host, Guid groupId, DateTimeOffset monthlyOpensAt)
    {
        var matchId = Guid.NewGuid();
        await WithDbActionAsync(host, async db =>
        {
            db.Matches.Add(new Match
            {
                Id = matchId,
                GroupId = groupId,
                Title = "Pelada legada",
                StartsAt = SchedulerContractDefaults.NextKickoff,
                Location = "Arena Legada",
                PlayerLimit = 14,
                Status = MatchStatus.RegistrationOpen,
                MonthlyRegistrationOpensAt = monthlyOpensAt,
                CasualRegistrationOpensAt = SchedulerContractDefaults.CasualOpens,
                ScheduleLocalDate = "2026-12-10",
            });
            await db.SaveChangesAsync();
        });
        return matchId;
    }

    private static async Task WaitForPendingClearedAsync(WebApplicationFactory<Program> host)
    {
        var deadline = DateTime.UtcNow.AddSeconds(15);
        while (DateTime.UtcNow < deadline)
        {
            if (!await PendingInDbAsync(host)) return;
            await Task.Delay(50);
        }

        throw new Xunit.Sdk.XunitException(
            "A reconciliação que já estava em andamento não concluiu depois da liberação do PATCH.");
    }

    private static async Task<bool> PendingInDbAsync(WebApplicationFactory<Program> host)
        => await WithDbAsync(host, db => db.RegistrationScheduleSyncStates.AsNoTracking()
            .Where(state => state.Id == RegistrationScheduleSyncState.SingletonId)
            .Select(state => state.Pending)
            .SingleOrDefaultAsync());

    private static async Task<long> ReadGenerationAsync(WebApplicationFactory<Program> host)
        => await WithDbAsync(host, db => db.RegistrationScheduleSyncStates.AsNoTracking()
            .Where(state => state.Id == RegistrationScheduleSyncState.SingletonId)
            .Select(state => state.Generation)
            .SingleOrDefaultAsync());

    private static async Task WaitForGenerationAsync(WebApplicationFactory<Program> host, long expected)
    {
        var deadline = DateTime.UtcNow.AddSeconds(15);
        while (DateTime.UtcNow < deadline)
        {
            if (await ReadGenerationAsync(host) >= expected) return;
            await Task.Delay(50);
        }

        throw new Xunit.Sdk.XunitException(
            $"A marcação da pendência não incrementou a geração para {expected} dentro do prazo.");
    }

    private static string? ParseSchedule(string? body)
    {
        if (string.IsNullOrWhiteSpace(body)) return null;
        using var document = JsonDocument.Parse(body);
        return document.RootElement.TryGetProperty("schedule", out var schedule)
            ? schedule.GetString()
            : null;
    }

    private static SchedulerCall RequireLastUpdate(SchedulerStub scheduler, string context)
    {
        var updates = scheduler.Updates;
        if (updates.Count == 0)
            throw SchedulerContractDefaults.MissingSchedulerCall(
                context, "atualizar o job do Cloud Scheduler com PATCH ...?updateMask=schedule", scheduler);
        return updates[^1];
    }

    private static async Task<T> WithDbAsync<T>(WebApplicationFactory<Program> host, Func<AppDbContext, Task<T>> query)
    {
        await using var scope = host.Services.CreateAsyncScope();
        return await query(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }

    private static async Task WithDbActionAsync(WebApplicationFactory<Program> host, Func<AppDbContext, Task> action)
    {
        await using var scope = host.Services.CreateAsyncScope();
        await action(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }

    public Task InitializeAsync() => Task.CompletedTask;

    public async Task DisposeAsync()
    {
        foreach (var host in _hosts) await host.DisposeAsync();
    }

    /// <summary>
    /// Simula o prazo interno esgotado na materialização depois do commit, sem falhar nas demais operações
    /// da agenda (salvar a configuração continua funcionando).
    /// </summary>
    private sealed class FailingMaterialization(IRegistrationScheduleService inner) : IRegistrationScheduleService
    {
        public Task<Guid?> EnsureNextMatchAsync(Guid groupId, CancellationToken ct = default)
            => throw new OperationCanceledException("prazo interno da materialização esgotado");

        public Task<RegistrationScheduleDto> GetAsync(Guid userId, Guid groupId, CancellationToken ct = default)
            => inner.GetAsync(userId, groupId, ct);

        public Task<RegistrationScheduleDto> UpdateAsync(
            Guid userId, Guid groupId, UpdateRegistrationScheduleRequest request, CancellationToken ct = default)
            => inner.UpdateAsync(userId, groupId, request, ct);

        public Task<int> NotifyDueOpeningsAsync(CancellationToken ct = default)
            => inner.NotifyDueOpeningsAsync(ct);

        public Task<MatchDetailDto> OpenNowAsync(
            Guid userId, Guid matchId, OpenNowRequest request, CancellationToken ct = default)
            => inner.OpenNowAsync(userId, matchId, request, ct);
    }

    /// <summary>
    /// Sobe a versão da partida por fora do escopo do aviso, simulando a edição concorrente da lista
    /// (admin confirmando vaga) entre a leitura e o SaveChanges do marcador.
    /// </summary>
    private sealed class VersionBumpOnNotice(
        INotificationTriggerService inner, IServiceScopeFactory scopes, int bumps) : INotificationTriggerService
    {
        private int _remaining = bumps;

        public async Task EnqueueScheduledMatchOpenAsync(
            Guid groupId, Guid matchId, IReadOnlyList<Guid> recipientUserIds, string window, CancellationToken ct = default)
        {
            if (Interlocked.Decrement(ref _remaining) >= 0)
            {
                await using var scope = scopes.CreateAsyncScope();
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                await db.Database.ExecuteSqlInterpolatedAsync(
                    $"UPDATE \"Matches\" SET \"Version\" = \"Version\" + 1 WHERE \"Id\" = {matchId}", ct);
            }

            await inner.EnqueueScheduledMatchOpenAsync(groupId, matchId, recipientUserIds, window, ct);
        }

        public Task EnqueueMatchOpenAsync(Guid groupId, Guid matchId, Guid actorUserId, CancellationToken ct = default)
            => inner.EnqueueMatchOpenAsync(groupId, matchId, actorUserId, ct);

        public Task EnqueueWaitlistPromotedAsync(Guid groupId, Guid matchId,
            IReadOnlyList<(Guid RegistrationId, Guid PlayerProfileId, DateTimeOffset ConfirmedAt)> promoted,
            CancellationToken ct = default)
            => inner.EnqueueWaitlistPromotedAsync(groupId, matchId, promoted, ct);

        public Task EnqueueDrawPublishedAsync(Guid groupId, Guid matchId, Guid drawId, DateTimeOffset confirmedAt,
            IReadOnlyList<(Guid PlayerProfileId, string TeamColor)> assignments, CancellationToken ct = default)
            => inner.EnqueueDrawPublishedAsync(groupId, matchId, drawId, confirmedAt, assignments, ct);

        public Task EnqueueMatchCompletedAsync(Guid groupId, Guid matchId,
            IReadOnlyList<Guid> participantProfileIds, CancellationToken ct = default)
            => inner.EnqueueMatchCompletedAsync(groupId, matchId, participantProfileIds, ct);

        public void SignalDispatcher() => inner.SignalDispatcher();
    }
}

/// <summary>
/// Compatibilidade de dados: um banco que ainda tem a pendência no SettingsJson (formato das versões
/// anteriores) passa a expor a mesma pendência no registro próprio criado pela migração.
/// </summary>
public sealed class RegistrationScheduleSyncStateMigrationTests : IDisposable
{
    private const string PreviousMigration = "20261205120936_RegistrationWaitlistedAt";
    private readonly string _path = Path.Combine(
        Path.GetTempPath(), $"fa-sync-state-{Guid.NewGuid():N}.db");

    [Fact]
    public async Task Legacy_pending_flag_is_imported_into_the_single_state_row()
    {
        await using (var db = CreateContext())
        {
            var migrator = db.Database.GetService<IMigrator>();
            await migrator.MigrateAsync(PreviousMigration);
        }

        await using (var db = CreateContext())
        {
            // Inserção pela EF: o JSON da configuração antiga vai como parâmetro, não como texto do comando.
            db.FootballGroups.Add(new FootballGroup
            {
                Id = Guid.Parse("11111111-1111-1111-1111-111111111111"),
                Name = "Legado",
                Slug = "legado",
                TimeZoneId = "America/Sao_Paulo",
                SettingsJson =
                    """{"DefaultPlayerLimit":14,"SchedulerSync":{"Pending":true,"Code":"scheduler_sync_failed"}}""",
                CreatedAt = new DateTimeOffset(2026, 12, 1, 0, 0, 0, TimeSpan.Zero),
            });
            await db.SaveChangesAsync();
        }

        await using (var db = CreateContext())
        {
            await db.Database.MigrateAsync();
            var state = await db.RegistrationScheduleSyncStates.SingleAsync();
            Assert.Equal(RegistrationScheduleSyncState.SingletonId, state.Id);
            Assert.True(state.Pending);
            Assert.Equal("scheduler_sync_failed", state.Code);
            Assert.True(state.Generation > 0);
        }
    }

    private AppDbContext CreateContext()
        => new(new DbContextOptionsBuilder<AppDbContext>()
            .UseSqlite($"Data Source={_path}")
            .Options);

    public void Dispose()
    {
        try { File.Delete(_path); }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
    }
}
