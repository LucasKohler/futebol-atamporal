using FutebolAtemporal.Domain.Entities;
using FutebolAtemporal.Domain.Enums;
using FutebolAtemporal.Domain.Services;
using FutebolAtemporal.Infrastructure.Persistence;
using FutebolAtemporal.Infrastructure.Services;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace FutebolAtemporal.Api.Tests;

/// <summary>
/// deploy-custo-zero 2.2: projeção do próximo disparo efetivo a partir da política de domínio e das
/// partidas persistidas ("Scheduler acompanha a agenda do app").
///
/// Cobre ocorrência já aberta (janelas gravadas na partida, não recalculadas), duas janelas do mesmo
/// grupo, múltiplos grupos, fuso do grupo e empate entre grupos. Também verifica os casos de borda da
/// projeção: ocorrência já persistida não é reaproveitada, janela vencida rearma para o próximo minuto,
/// agenda desativada depois da materialização ainda arma as janelas salvas, partida manual bloqueia a
/// materialização sem armar aviso agendado e agenda desativada sem janela pendente pausa.
/// </summary>
public sealed class RegistrationScheduleProjectionTests
    : IClassFixture<WebApplicationFactory<Program>>, IAsyncLifetime
{
    // Sexta, 04/12/2026 12:00 em São Paulo; próxima partida na quinta, 10/12, 20:00 (23:00 UTC).
    private static readonly DateTimeOffset Friday = new(2026, 12, 4, 15, 0, 0, TimeSpan.Zero);
    private static readonly DateTimeOffset MonthlyOpens = new(2026, 12, 8, 15, 0, 0, TimeSpan.Zero);
    private static readonly DateTimeOffset CasualOpens = new(2026, 12, 9, 15, 0, 0, TimeSpan.Zero);
    private static readonly DateTimeOffset Kickoff = new(2026, 12, 10, 23, 0, 0, TimeSpan.Zero);
    private static readonly DateTimeOffset FollowingMonthOpens = new(2026, 12, 15, 15, 0, 0, TimeSpan.Zero);

    private readonly ProjectionClock _clock = new(Friday);
    private readonly WebApplicationFactory<Program> _host;

    public RegistrationScheduleProjectionTests(WebApplicationFactory<Program> fixture)
    {
        _host = fixture.WithWebHostBuilder(builder =>
        {
            builder.UseSetting("Database:UseSqlite", "true");
            builder.UseSetting("ConnectionStrings:Default", $"Data Source=projection-{Guid.NewGuid():N}.db");
            builder.UseSetting("Seed:AdminPhone", "11999999999");
            // O worker periódico fica desligado: o alvo é calculado quando o teste pede.
            builder.UseSetting("RegistrationSchedule:WorkerEnabled", "false");
            builder.ConfigureTestServices(services =>
                services.Replace(ServiceDescriptor.Singleton<TimeProvider>(_clock)));
        });
    }

    [Fact]
    public async Task Saved_policy_projects_the_next_monthly_window_in_utc()
    {
        var groupId = await AddGroupAsync("America/Sao_Paulo", Schedule());

        var target = await ProjectAsync();

        Assert.NotNull(target);
        Assert.Equal(MonthlyOpens, target!.FireAt);
        Assert.Equal(groupId, target.GroupId);
        Assert.Equal(RegistrationScheduleFireTarget.MonthlyWindow, target.Window);
        Assert.Null(target.MatchId);
        Assert.Equal("2026-12-10", target.ScheduleLocalDate);
        Assert.Equal("0 15 8 12 *", target.Cron);
    }

    [Fact]
    public async Task Group_timezone_converts_the_same_local_window_to_another_utc_instant()
    {
        await AddGroupAsync("America/Manaus", Schedule());

        var target = await ProjectAsync();

        Assert.NotNull(target);
        // 12:00 em Manaus (UTC-4) = 16:00 UTC; o cron é sempre em UTC.
        Assert.Equal(new DateTimeOffset(2026, 12, 8, 16, 0, 0, TimeSpan.Zero), target!.FireAt);
        Assert.Equal("0 16 8 12 *", target.Cron);
    }

    [Fact]
    public async Task Materialized_occurrence_uses_its_persisted_windows_instead_of_recomputing_the_policy()
    {
        var groupId = await AddGroupAsync("America/Sao_Paulo", Schedule());
        var persistedWindow = new DateTimeOffset(2026, 12, 8, 18, 0, 0, TimeSpan.Zero);
        var matchId = await AddMatchAsync(groupId, persistedWindow, CasualOpens);

        var target = await ProjectAsync();

        Assert.NotNull(target);
        Assert.Equal(persistedWindow, target!.FireAt);
        Assert.NotEqual(MonthlyOpens, target.FireAt);
        Assert.Equal(matchId, target.MatchId);
        Assert.Equal(RegistrationScheduleFireTarget.MonthlyWindow, target.Window);
        Assert.Equal("0 18 8 12 *", target.Cron);
    }

    [Fact]
    public async Task Second_window_of_the_same_group_is_the_next_fire_after_the_first_is_notified()
    {
        var groupId = await AddGroupAsync("America/Sao_Paulo", Schedule());
        await AddMatchAsync(groupId, MonthlyOpens, CasualOpens, monthlyNotifiedAt: MonthlyOpens);

        var target = await ProjectAsync();

        Assert.NotNull(target);
        Assert.Equal(CasualOpens, target!.FireAt);
        Assert.Equal(RegistrationScheduleFireTarget.CasualWindow, target.Window);
        Assert.Equal("2026-12-10", target.ScheduleLocalDate);
        Assert.Equal("0 15 9 12 *", target.Cron);
    }

    [Fact]
    public async Task Open_occurrence_without_pending_window_pauses_the_job()
    {
        var groupId = await AddGroupAsync("America/Sao_Paulo", Schedule());
        await AddMatchAsync(groupId, MonthlyOpens, CasualOpens, MonthlyOpens, CasualOpens);

        Assert.Null(await ProjectAsync());
    }

    [Theory]
    [InlineData(MatchStatus.Completed)]
    [InlineData(MatchStatus.Cancelled)]
    public async Task Persisted_occurrence_releases_the_following_week(MatchStatus status)
    {
        var groupId = await AddGroupAsync("America/Sao_Paulo", Schedule());
        await AddMatchAsync(groupId, MonthlyOpens, CasualOpens, status: status);

        var target = await ProjectAsync();

        Assert.NotNull(target);
        Assert.Equal(FollowingMonthOpens, target!.FireAt);
        Assert.Equal("2026-12-17", target.ScheduleLocalDate);
        Assert.Null(target.MatchId);
        Assert.Equal("0 15 15 12 *", target.Cron);
    }

    [Fact]
    public async Task Earliest_opening_across_groups_wins()
    {
        var primary = await AddGroupAsync("America/Sao_Paulo", Schedule());
        var earlier = await AddGroupAsync("America/Sao_Paulo", Schedule(monthlyTime: "10:00"));

        var target = await ProjectAsync();

        Assert.NotNull(target);
        // 10:00 em São Paulo = 13:00 UTC, antes dos 12:00 (15:00 UTC) do grupo principal.
        Assert.Equal(new DateTimeOffset(2026, 12, 8, 13, 0, 0, TimeSpan.Zero), target!.FireAt);
        Assert.Equal(earlier, target.GroupId);
        Assert.NotEqual(primary, target.GroupId);
        Assert.Equal("0 13 8 12 *", target.Cron);
    }

    [Fact]
    public async Task Tie_across_groups_is_deterministic_and_returns_a_single_target()
    {
        var first = await AddGroupAsync("America/Sao_Paulo", Schedule());
        var second = await AddGroupAsync("America/Sao_Paulo", Schedule());

        var target = await ProjectAsync();
        var repeated = await ProjectAsync();

        Assert.NotNull(target);
        Assert.Equal(MonthlyOpens, target!.FireAt);
        Assert.Equal(target, repeated);
        // Empate: vence o grupo de menor identificador, de forma reprodutível.
        var expected = first.CompareTo(second) < 0 ? first : second;
        Assert.Equal(expected, target.GroupId);
    }

    [Fact]
    public async Task Overdue_pending_window_is_rearmed_to_the_next_minute_instead_of_the_past()
    {
        var groupId = await AddGroupAsync("America/Sao_Paulo", Schedule());
        var overdue = new DateTimeOffset(2026, 12, 8, 14, 59, 0, TimeSpan.Zero);
        await AddMatchAsync(groupId, overdue, CasualOpens);
        _clock.Now = new DateTimeOffset(2026, 12, 8, 15, 0, 20, TimeSpan.Zero);

        var target = await ProjectAsync();

        Assert.NotNull(target);
        Assert.Equal(new DateTimeOffset(2026, 12, 8, 15, 1, 0, TimeSpan.Zero), target!.FireAt);
        Assert.Equal(RegistrationScheduleFireTarget.MonthlyWindow, target.Window);
        Assert.Equal("1 15 8 12 *", target.Cron);
    }

    [Fact]
    public async Task Disabled_or_invalid_schedules_are_not_projected()
    {
        await AddGroupAsync("America/Sao_Paulo", Schedule(enabled: false));
        var invalid = Schedule();
        invalid.CasualOpenDay = DayOfWeek.Monday; // avulsos antes dos mensalistas
        await AddGroupAsync("America/Sao_Paulo", invalid);

        Assert.Null(await ProjectAsync());
    }

    [Fact]
    public async Task Disabled_schedule_still_arms_a_pending_window_of_the_scheduled_match()
    {
        var groupId = await AddGroupAsync("America/Sao_Paulo", Schedule(enabled: false));
        var matchId = await AddMatchAsync(groupId, MonthlyOpens, CasualOpens);

        var target = await ProjectAsync();

        // Desativar a agenda depois da materialização não apaga o aviso pendente da partida:
        // NotifyDueOpeningsAsync continua lendo ScheduleLocalDate != null + RegistrationOpen.
        Assert.NotNull(target);
        Assert.Equal(MonthlyOpens, target!.FireAt);
        Assert.Equal(matchId, target.MatchId);
        Assert.Equal(RegistrationScheduleFireTarget.MonthlyWindow, target.Window);
        Assert.Equal("0 15 8 12 *", target.Cron);
    }

    [Fact]
    public async Task Disabled_schedule_still_arms_the_second_pending_window_of_the_scheduled_match()
    {
        var groupId = await AddGroupAsync("America/Sao_Paulo", Schedule(enabled: false));
        await AddMatchAsync(groupId, MonthlyOpens, CasualOpens, monthlyNotifiedAt: MonthlyOpens);

        var target = await ProjectAsync();

        Assert.NotNull(target);
        Assert.Equal(CasualOpens, target!.FireAt);
        Assert.Equal(RegistrationScheduleFireTarget.CasualWindow, target.Window);
        Assert.Equal("0 15 9 12 *", target.Cron);
    }

    [Fact]
    public async Task Disabled_schedule_without_pending_persisted_window_pauses()
    {
        var groupId = await AddGroupAsync("America/Sao_Paulo", Schedule(enabled: false));
        await AddMatchAsync(groupId, MonthlyOpens, CasualOpens, MonthlyOpens, CasualOpens);

        Assert.Null(await ProjectAsync());
    }

    [Fact]
    public async Task Manual_match_blocks_materialization_without_arming_a_scheduled_notice()
    {
        var groupId = await AddGroupAsync("America/Sao_Paulo", Schedule());
        await AddMatchAsync(groupId, MonthlyOpens, CasualOpens, scheduleLocalDate: null);

        // A partida manual (sem ScheduleLocalDate) não recebe aviso da agenda e impede que a
        // ocorrência seguinte seja materializada; não há disparo a armar.
        Assert.Null(await ProjectAsync());
    }

    private async Task<RegistrationScheduleFireTarget?> ProjectAsync()
    {
        await using var scope = _host.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<IRegistrationScheduleProjection>().NextAsync();
    }

    private async Task<Guid> AddGroupAsync(string timeZoneId, RegistrationScheduleSettings schedule)
    {
        var groupId = Guid.NewGuid();
        var settings = new GroupSettings { RegistrationSchedule = schedule };

        await WithDbActionAsync(async db =>
        {
            db.FootballGroups.Add(new FootballGroup
            {
                Id = groupId,
                Name = $"Grupo {groupId:N}",
                Slug = $"grupo-{groupId:N}",
                TimeZoneId = timeZoneId,
                SettingsJson = settings.ToJson(),
            });
            await db.SaveChangesAsync();
        });

        return groupId;
    }

    private async Task<Guid> AddMatchAsync(
        Guid groupId,
        DateTimeOffset monthlyOpensAt,
        DateTimeOffset casualOpensAt,
        DateTimeOffset? monthlyNotifiedAt = null,
        DateTimeOffset? casualNotifiedAt = null,
        MatchStatus status = MatchStatus.RegistrationOpen,
        string? scheduleLocalDate = "2026-12-10")
    {
        var matchId = Guid.NewGuid();
        await WithDbActionAsync(async db =>
        {
            db.Matches.Add(new Match
            {
                Id = matchId,
                GroupId = groupId,
                Title = "Pelada de quinta",
                StartsAt = Kickoff,
                Location = "Arena Pombal",
                PlayerLimit = 14,
                Status = status,
                MonthlyRegistrationOpensAt = monthlyOpensAt,
                CasualRegistrationOpensAt = casualOpensAt,
                MonthlyOpenNotifiedAt = monthlyNotifiedAt,
                CasualOpenNotifiedAt = casualNotifiedAt,
                ScheduleLocalDate = scheduleLocalDate,
            });
            await db.SaveChangesAsync();
        });

        return matchId;
    }

    private async Task WithDbActionAsync(Func<AppDbContext, Task> action)
    {
        await using var scope = _host.Services.CreateAsyncScope();
        await action(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }

    private static RegistrationScheduleSettings Schedule(
        string monthlyTime = "12:00",
        string casualTime = "12:00",
        bool enabled = true) => new()
    {
        Enabled = enabled,
        MatchDay = DayOfWeek.Thursday,
        MatchTime = "20:00",
        Location = "Arena Pombal",
        Title = "Pelada de quinta",
        PlayerLimit = 14,
        MonthlyOpenDay = DayOfWeek.Tuesday,
        MonthlyOpenTime = monthlyTime,
        CasualOpenDay = DayOfWeek.Wednesday,
        CasualOpenTime = casualTime,
    };

    public Task InitializeAsync() => Task.CompletedTask;

    public async Task DisposeAsync() => await _host.DisposeAsync();

    private sealed class ProjectionClock(DateTimeOffset now) : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = now;

        public override DateTimeOffset GetUtcNow() => Now;
    }
}
