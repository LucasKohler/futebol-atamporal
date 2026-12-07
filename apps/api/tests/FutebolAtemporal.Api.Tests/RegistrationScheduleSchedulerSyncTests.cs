using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FutebolAtemporal.Domain.Entities;
using FutebolAtemporal.Domain.Enums;
using FutebolAtemporal.Domain.Services;
using FutebolAtemporal.Infrastructure.Persistence;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Http;

namespace FutebolAtemporal.Api.Tests;

/// <summary>
/// deploy-custo-zero 2.1: contrato de "Scheduler acompanha a agenda do app" (registration-openings).
///
/// Cobre fuso, janelas distintas e coincidentes, partida já criada, término/cancelamento que libera a
/// próxima ocorrência, agenda desativada, falha externa depois de salvar e nova tentativa. O adaptador
/// falso do Scheduler (<see cref="SchedulerStub"/>) substitui o transporte HTTP e verifica que o pedido
/// remoto altera apenas o campo schedule (updateMask=schedule) e não transmite a credencial do gatilho.
///
/// Enquanto 2.2/2.3 não existirem, cada cenário falha com diagnóstico explícito do contrato violado.
/// </summary>
public sealed class RegistrationScheduleSchedulerSyncTests : IClassFixture<WebApplicationFactory<Program>>, IAsyncLifetime
{
    private readonly SchedulerTestClock _clock = new(SchedulerContractDefaults.Friday);
    private readonly SchedulerStub _scheduler = new();
    private readonly WebApplicationFactory<Program> _host;

    public RegistrationScheduleSchedulerSyncTests(WebApplicationFactory<Program> fixture)
    {
        var clock = _clock;
        var scheduler = _scheduler;
        _host = fixture.WithWebHostBuilder(builder =>
        {
            builder.UseSetting("Database:UseSqlite", "true");
            builder.UseSetting("ConnectionStrings:Default", $"Data Source=scheduler-{Guid.NewGuid():N}.db");
            SchedulerContractDefaults.Apply(builder);
            builder.ConfigureTestServices(services =>
            {
                services.Replace(ServiceDescriptor.Singleton<TimeProvider>(clock));
                services.AddSingleton<IHttpMessageHandlerBuilderFilter>(new SchedulerHandlerFilter(scheduler));
            });
        });
    }

    [Fact]
    public async Task Saving_an_active_schedule_targets_the_next_opening_in_the_group_timezone()
    {
        var (admin, groupId) = await AdminAsync();

        var saved = await SchedulerHttp.ReadAsync(
            await admin.PutAsJsonAsync(Route(groupId), SchedulerContractDefaults.Schedule()));
        Assert.True(saved.GetProperty("enabled").GetBoolean());

        var update = RequireLastUpdate("salvar a agenda ativa");
        SchedulerAssertions.OnlySchedule(update);
        SchedulerContractDefaults.AssertCron(
            SchedulerContractDefaults.CronFor(SchedulerContractDefaults.MonthlyOpens),
            _scheduler.LastSchedule,
            "salvar a agenda ativa");
        Assert.Empty(_scheduler.Pauses);
        AssertSchedulerContract();
    }

    [Fact]
    public async Task Group_timezone_converts_the_same_local_opening_to_another_utc_slot()
    {
        var (admin, groupId) = await AdminAsync();
        await SetGroupTimeZoneAsync(groupId, "America/Manaus");

        await SchedulerHttp.ReadAsync(
            await admin.PutAsJsonAsync(Route(groupId), SchedulerContractDefaults.Schedule()));

        var update = RequireLastUpdate("salvar a agenda no fuso de Manaus");
        SchedulerAssertions.OnlySchedule(update);
        // 12:00 em Manaus (UTC-4) = 16:00 UTC; o cron é sempre em UTC.
        SchedulerContractDefaults.AssertCron(
            SchedulerContractDefaults.CronFor(SchedulerContractDefaults.MonthlyOpens.AddHours(1)),
            _scheduler.LastSchedule,
            "agenda interpretada no fuso do grupo");
        AssertSchedulerContract();
    }

    [Fact]
    public async Task Distinct_windows_rearm_to_the_casual_opening_and_pause_after_the_last_one()
    {
        var (admin, groupId) = await AdminAsync();
        await SaveAsync(admin, groupId, SchedulerContractDefaults.Schedule());

        _clock.Now = SchedulerContractDefaults.MonthlyOpens.AddMinutes(1);
        await RunSchedulerCycleAsync();
        var update = RequireLastUpdate("rearmar depois da janela de mensalistas");
        SchedulerAssertions.OnlySchedule(update);
        SchedulerContractDefaults.AssertCron(
            SchedulerContractDefaults.CronFor(SchedulerContractDefaults.CasualOpens),
            _scheduler.LastSchedule,
            "a próxima janela pendente é a dos avulsos");

        // A última janela da partida em andamento já abriu: não há próxima ocorrência enquanto a
        // partida não termina, então o job fica pausado.
        _clock.Now = SchedulerContractDefaults.CasualOpens.AddMinutes(1);
        _scheduler.ClearCalls();
        await RunSchedulerCycleAsync();

        var pause = RequirePause("ficar sem janela pendente");
        SchedulerAssertions.Pause(pause);
        Assert.Empty(_scheduler.Updates);
        AssertSchedulerContract();
    }

    [Fact]
    public async Task Coincident_windows_across_groups_share_one_reconciliation()
    {
        var (_, groupId) = await AdminAsync();
        // As duas agendas já existem com a mesma janela: uma única reconciliação deve cobrir as duas.
        await SetGroupScheduleAsync(groupId, SchedulerContractDefaults.GroupSettingsJson());
        await AddGroupAsync("America/Sao_Paulo", SchedulerContractDefaults.GroupSettingsJson());

        _scheduler.ClearCalls();
        await RunSchedulerCycleAsync();

        var update = RequireLastUpdate("reconciliar janelas coincidentes de dois grupos");
        SchedulerAssertions.OnlySchedule(update);
        SchedulerContractDefaults.AssertCron(
            SchedulerContractDefaults.CronFor(SchedulerContractDefaults.MonthlyOpens),
            _scheduler.LastSchedule,
            "as duas agendas abrem no mesmo instante");
        Assert.Single(_scheduler.Updates);
        Assert.Equal(2, await CountMatchesAsync());
        AssertSchedulerContract();
    }

    [Fact]
    public async Task Earliest_opening_across_groups_wins()
    {
        var (admin, groupId) = await AdminAsync();
        await SaveAsync(admin, groupId, SchedulerContractDefaults.Schedule());
        await AddGroupAsync("America/Sao_Paulo", SchedulerContractDefaults.GroupSettingsJson(monthlyTime: "10:00"));

        _scheduler.ClearCalls();
        await RunSchedulerCycleAsync();

        var update = RequireLastUpdate("escolher a janela mais próxima entre grupos");
        SchedulerAssertions.OnlySchedule(update);
        // 10:00 em São Paulo = 13:00 UTC, antes dos 12:00 do grupo principal.
        SchedulerContractDefaults.AssertCron(
            SchedulerContractDefaults.CronFor(SchedulerContractDefaults.MonthlyOpens.AddHours(-2)),
            _scheduler.LastSchedule,
            "a próxima janela entre todas as agendas ativas");
        Assert.Single(_scheduler.Updates);
        AssertSchedulerContract();
    }

    [Fact]
    public async Task Existing_materialized_match_uses_its_persisted_windows_instead_of_recomputing_the_policy()
    {
        var (admin, groupId) = await AdminAsync();
        await SaveAsync(admin, groupId, SchedulerContractDefaults.Schedule());
        var upcoming = await SchedulerHttp.ReadAsync(await admin.GetAsync($"/api/matches/upcoming?groupId={groupId}"));
        var matchId = upcoming.GetProperty("match").GetProperty("id").GetGuid();
        Assert.Equal("2026-12-10", (await WithDbAsync(db => db.Matches.SingleAsync(m => m.Id == matchId))).ScheduleLocalDate);

        // A partida já criada tem a janela efetiva gravada; o Scheduler deve segui-la, não o horário
        // da agenda recém-salva.
        var persistedWindow = new DateTimeOffset(2026, 12, 8, 18, 0, 0, TimeSpan.Zero);
        await WithDbActionAsync(async db =>
        {
            var match = await db.Matches.SingleAsync(m => m.Id == matchId);
            match.MonthlyRegistrationOpensAt = persistedWindow;
            await db.SaveChangesAsync();
        });

        _scheduler.ClearCalls();
        await SaveAsync(admin, groupId, SchedulerContractDefaults.Schedule());

        var update = RequireLastUpdate("reconciliar a agenda com a partida já criada");
        SchedulerAssertions.OnlySchedule(update);
        SchedulerContractDefaults.AssertCron(
            SchedulerContractDefaults.CronFor(persistedWindow),
            _scheduler.LastSchedule,
            "as janelas efetivas da partida materializada");
        Assert.Equal(1, await CountMatchesAsync(groupId));
        AssertSchedulerContract();
    }

    [Fact]
    public async Task Completed_match_releases_the_following_occurrence()
    {
        var (admin, groupId) = await AdminAsync();
        await SaveAsync(admin, groupId, SchedulerContractDefaults.Schedule());
        await SchedulerHttp.ReadAsync(await admin.GetAsync($"/api/matches/upcoming?groupId={groupId}"));

        await WithDbActionAsync(async db =>
        {
            var match = await db.Matches.SingleAsync(m => m.GroupId == groupId);
            match.Status = MatchStatus.Completed;
            await db.SaveChangesAsync();
        });

        _clock.Now = SchedulerContractDefaults.NextKickoff.AddHours(3);
        _scheduler.ClearCalls();
        await RunSchedulerCycleAsync();

        var update = RequireLastUpdate("liberar a ocorrência seguinte depois do término");
        SchedulerAssertions.OnlySchedule(update);
        SchedulerContractDefaults.AssertCron(
            SchedulerContractDefaults.CronFor(SchedulerContractDefaults.FollowingMonthOpens),
            _scheduler.LastSchedule,
            "a próxima ocorrência semanal depois da partida concluída");
        var dates = await WithDbAsync(db => db.Matches
            .Where(m => m.GroupId == groupId)
            .Select(m => m.ScheduleLocalDate)
            .ToListAsync());
        Assert.Contains("2026-12-17", dates);
        AssertSchedulerContract();
    }

    [Fact]
    public async Task Cancelling_the_open_match_releases_the_following_occurrence()
    {
        var (admin, groupId) = await AdminAsync();
        await SaveAsync(admin, groupId, SchedulerContractDefaults.Schedule());
        var upcoming = await SchedulerHttp.ReadAsync(await admin.GetAsync($"/api/matches/upcoming?groupId={groupId}"));
        var matchId = upcoming.GetProperty("match").GetProperty("id").GetGuid();

        _scheduler.ClearCalls();
        var cancelled = await admin.PostAsJsonAsync($"/api/matches/{matchId}/transition", new { status = "Cancelled" });
        Assert.Equal(HttpStatusCode.OK, cancelled.StatusCode);
        await cancelled.Content.ReadAsStringAsync();

        var update = RequireLastUpdate("liberar a ocorrência seguinte depois do cancelamento");
        SchedulerAssertions.OnlySchedule(update);
        SchedulerContractDefaults.AssertCron(
            SchedulerContractDefaults.CronFor(SchedulerContractDefaults.FollowingMonthOpens),
            _scheduler.LastSchedule,
            "a próxima ocorrência semanal depois do cancelamento");
        var dates = await WithDbAsync(db => db.Matches
            .Where(m => m.GroupId == groupId)
            .Select(m => m.ScheduleLocalDate)
            .ToListAsync());
        Assert.Contains("2026-12-17", dates);
        AssertSchedulerContract();
    }

    [Fact]
    public async Task Disabling_the_schedule_pauses_the_job_and_reenabling_resumes_it()
    {
        var (admin, groupId) = await AdminAsync();

        var saved = await SchedulerHttp.ReadAsync(
            await admin.PutAsJsonAsync(Route(groupId), SchedulerContractDefaults.Schedule(enabled: false)));
        Assert.False(saved.GetProperty("enabled").GetBoolean());

        var pause = RequirePause("desativar a agenda");
        SchedulerAssertions.Pause(pause);
        Assert.Empty(_scheduler.Updates);
        Assert.Equal(0, await CountMatchesAsync(groupId));
        Assert.Equal(HttpStatusCode.NotFound,
            (await admin.GetAsync($"/api/matches/upcoming?groupId={groupId}")).StatusCode);

        _scheduler.ClearCalls();
        await SaveAsync(admin, groupId, SchedulerContractDefaults.Schedule());

        var resume = RequireResume("reativar a agenda");
        SchedulerAssertions.Resume(resume);
        SchedulerContractDefaults.AssertCron(
            SchedulerContractDefaults.CronFor(SchedulerContractDefaults.MonthlyOpens),
            _scheduler.LastSchedule,
            "a agenda reativada volta à próxima janela");
        AssertSchedulerContract();
    }

    [Fact]
    public async Task External_failure_keeps_the_saved_schedule_pending_and_a_retry_applies_it()
    {
        var (admin, groupId) = await AdminAsync();
        _scheduler.FailNextUpdates(1);

        var failedSave = await admin.PutAsJsonAsync(Route(groupId), SchedulerContractDefaults.Schedule());
        var failedBody = await SchedulerHttp.ReadAsync(failedSave);
        SchedulerAssertions.SyncPending(failedBody, pending: true, "salvar com o Scheduler indisponível");

        var failedCall = RequireLastUpdate("salvar com o Scheduler indisponível");
        SchedulerAssertions.OnlySchedule(failedCall);
        SchedulerContractDefaults.AssertCron(
            SchedulerContractDefaults.CronFor(SchedulerContractDefaults.MonthlyOpens),
            _scheduler.LastSchedule,
            "o pedido remoto que falhou já tinha o cron correto");

        var reread = await SchedulerHttp.ReadAsync(await admin.GetAsync(Route(groupId)));
        SchedulerAssertions.SyncPending(reread, pending: true, "reler a agenda depois da falha externa");

        var settingsJson = await WithDbAsync(db => db.FootballGroups
            .Where(group => group.Id == groupId)
            .Select(group => group.SettingsJson)
            .SingleAsync());
        var settings = GroupSettings.Parse(settingsJson);
        Assert.NotNull(settings.RegistrationSchedule);
        Assert.True(settings.RegistrationSchedule!.Enabled);
        Assert.Equal("12:00", settings.RegistrationSchedule.MonthlyOpenTime);

        _scheduler.ClearCalls();
        var retried = await admin.PutAsJsonAsync(Route(groupId), SchedulerContractDefaults.Schedule());
        var retriedBody = await SchedulerHttp.ReadAsync(retried);
        SchedulerAssertions.SyncPending(retriedBody, pending: false, "repetir o salvamento depois da falha");

        var retryCall = RequireLastUpdate("repetir o salvamento depois da falha");
        SchedulerAssertions.OnlySchedule(retryCall);
        SchedulerContractDefaults.AssertCron(
            SchedulerContractDefaults.CronFor(SchedulerContractDefaults.MonthlyOpens),
            _scheduler.LastSchedule,
            "a nova tentativa aplica a agenda persistida");
        Assert.Single(_scheduler.Updates);
        AssertSchedulerContract();
    }

    [Fact]
    public async Task Repeating_the_scheduled_cycle_is_idempotent()
    {
        var (admin, groupId) = await AdminAsync();
        await SaveAsync(admin, groupId, SchedulerContractDefaults.Schedule());
        var initial = RequireLastUpdate("salvar a agenda antes de repetir o ciclo");
        SchedulerAssertions.OnlySchedule(initial);
        SchedulerContractDefaults.AssertCron(
            SchedulerContractDefaults.CronFor(SchedulerContractDefaults.MonthlyOpens),
            _scheduler.LastSchedule,
            "salvar a agenda antes de repetir o ciclo");

        _scheduler.ClearCalls();
        await RunSchedulerCycleAsync();
        foreach (var update in _scheduler.Updates)
        {
            SchedulerAssertions.OnlySchedule(update);
            SchedulerContractDefaults.AssertCron(
                SchedulerContractDefaults.CronFor(SchedulerContractDefaults.MonthlyOpens),
                _scheduler.LastSchedule,
                "repetir o ciclo sem mudança de janela");
        }

        // A chamada agendada repetida não pode materializar uma segunda partida para a mesma ocorrência.
        Assert.Equal(1, await CountMatchesAsync(groupId));
        AssertSchedulerContract();
    }

    private static string Route(Guid groupId) => $"/api/groups/{groupId}/registration-schedule";

    private async Task<(HttpClient Admin, Guid GroupId)> AdminAsync()
    {
        var admin = _host.CreateClient();
        (await TestAuth.LoginAsync(admin, SchedulerContractDefaults.AdminPhone)).EnsureSuccessStatusCode();
        var me = await SchedulerHttp.ReadAsync(await admin.GetAsync("/api/auth/me"));
        return (admin, me.GetProperty("memberships")[0].GetProperty("groupId").GetGuid());
    }

    private static async Task SaveAsync(HttpClient admin, Guid groupId, object schedule)
    {
        var saved = await admin.PutAsJsonAsync(Route(groupId), schedule);
        await SchedulerHttp.ReadAsync(saved);
    }

    private async Task RunSchedulerCycleAsync()
    {
        using var client = _host.CreateClient();
        var response = await SchedulerHttp.SendTriggerAsync(client);
        await SchedulerHttp.AssertNoContentAsync(response);
    }

    private async Task<Guid> AddGroupAsync(string timeZoneId, string settingsJson)
    {
        var groupId = Guid.NewGuid();
        await WithDbActionAsync(async db =>
        {
            db.FootballGroups.Add(new FootballGroup
            {
                Id = groupId,
                Name = "Grupo paralelo",
                Slug = $"grupo-{groupId:N}",
                TimeZoneId = timeZoneId,
                SettingsJson = settingsJson,
            });
            await db.SaveChangesAsync();
        });
        return groupId;
    }

    private async Task SetGroupTimeZoneAsync(Guid groupId, string timeZoneId)
        => await WithDbActionAsync(async db =>
        {
            var group = await db.FootballGroups.SingleAsync(item => item.Id == groupId);
            group.TimeZoneId = timeZoneId;
            await db.SaveChangesAsync();
        });

    private async Task SetGroupScheduleAsync(Guid groupId, string settingsJson)
        => await WithDbActionAsync(async db =>
        {
            var group = await db.FootballGroups.SingleAsync(item => item.Id == groupId);
            group.SettingsJson = settingsJson;
            await db.SaveChangesAsync();
        });

    private async Task<int> CountMatchesAsync(Guid? groupId = null)
        => await WithDbAsync(db => groupId is null
            ? db.Matches.CountAsync()
            : db.Matches.CountAsync(match => match.GroupId == groupId));

    private async Task<T> WithDbAsync<T>(Func<AppDbContext, Task<T>> query)
    {
        await using var scope = _host.Services.CreateAsyncScope();
        return await query(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }

    private async Task WithDbActionAsync(Func<AppDbContext, Task> action)
    {
        await using var scope = _host.Services.CreateAsyncScope();
        await action(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }

    private SchedulerCall RequireLastUpdate(string context)
    {
        var updates = _scheduler.Updates;
        if (updates.Count == 0)
        {
            throw SchedulerContractDefaults.MissingSchedulerCall(
                context,
                "atualizar o job do Cloud Scheduler com PATCH ...?updateMask=schedule",
                _scheduler);
        }

        return updates[^1];
    }

    private void AssertSchedulerContract()
    {
        _scheduler.AssertNoTriggerSecret(SchedulerContractDefaults.TriggerSecret);
        _scheduler.AssertNoJobCreationOrDeletion();
    }

    private SchedulerCall RequirePause(string context)
    {
        var pauses = _scheduler.Pauses;
        if (pauses.Count == 0)
            throw SchedulerContractDefaults.MissingSchedulerCall(context, "pausar o job do Cloud Scheduler", _scheduler);
        return pauses[^1];
    }

    private SchedulerCall RequireResume(string context)
    {
        var resumes = _scheduler.Resumes;
        if (resumes.Count == 0)
            throw SchedulerContractDefaults.MissingSchedulerCall(context, "retomar o job do Cloud Scheduler", _scheduler);
        return resumes[^1];
    }

    public Task InitializeAsync() => Task.CompletedTask;

    public async Task DisposeAsync() => await _host.DisposeAsync();
}
