using System.Net.Http.Json;
using FutebolAtemporal.Domain.Entities;
using FutebolAtemporal.Infrastructure.Persistence;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Http;
using Xunit.Abstractions;

namespace FutebolAtemporal.Api.Tests;

/// <summary>
/// deploy-custo-zero 2.1: serialização das reconciliações no PostgreSQL, reproduzível sem Neon.
///
/// O caso usa um PostgreSQL descartável informado por FUTEBOLATEMPORAL_TEST_POSTGRES; o helper cria
/// um banco exclusivo, deixa o host aplicar as migrações e o destrói no fim. Sem a variável o teste é
/// ignorado; com FUTEBOLATEMPORAL_REQUIRE_POSTGRES=1 a ausência falha explicitamente.
///
/// Duas instâncias da API (dois containers de DI) compartilham o mesmo banco e o mesmo adaptador
/// falso do Scheduler. O adaptador atrasa o primeiro PATCH para forçar sobreposição. Com a trava de
/// transação por instalação (2.3), a segunda reconciliação espera a primeira, inclusive entre
/// instâncias; sem a trava, as duas chegam juntas ao Scheduler. Uma trava apenas em memória do
/// processo passaria neste teste, mas não é aceita pelo desenho (pooler e múltiplas instâncias).
/// </summary>
public sealed class RegistrationSchedulePostgresSerializationTests
    : IClassFixture<WebApplicationFactory<Program>>, IAsyncLifetime
{
    private readonly WebApplicationFactory<Program> _fixture;
    private readonly ITestOutputHelper _output;
    private readonly SchedulerTestClock _clock = new(SchedulerContractDefaults.Friday);
    private PostgresTestDatabase? _database;
    private SchedulerStub? _scheduler;
    private RequestStartSignal? _requestSignal;
    private WebApplicationFactory<Program>? _firstHost;
    private WebApplicationFactory<Program>? _secondHost;
    private HttpClient? _firstAdmin;
    private HttpClient? _secondAdmin;

    public RegistrationSchedulePostgresSerializationTests(
        WebApplicationFactory<Program> fixture,
        ITestOutputHelper output)
    {
        _fixture = fixture;
        _output = output;
    }

    [Fact]
    public async Task Concurrent_saves_are_serialized_and_the_last_saved_schedule_wins()
    {
        if (_firstAdmin is null || _secondAdmin is null || _scheduler is null || _requestSignal is null)
        {
            _output.WriteLine(PostgresTestDatabase.SkipMessage);
            return;
        }

        var firstAdmin = _firstAdmin;
        var secondAdmin = _secondAdmin;
        var scheduler = _scheduler;
        var requestSignal = _requestSignal;
        var me = await SchedulerHttp.ReadAsync(await firstAdmin.GetAsync("/api/auth/me"));
        var groupId = me.GetProperty("memberships")[0].GetProperty("groupId").GetGuid();
        var route = $"/api/groups/{groupId}/registration-schedule";

        var requestsBefore = requestSignal.Count;
        var first = firstAdmin.PutAsJsonAsync(route, SchedulerContractDefaults.Schedule(monthlyTime: "12:00"));
        await scheduler.WaitForFirstUpdateAsync(TimeSpan.FromSeconds(15));
        var second = secondAdmin.PutAsJsonAsync(route, SchedulerContractDefaults.Schedule(monthlyTime: "13:00"));
        await requestSignal.WaitForCountAsync(requestsBefore + 2, TimeSpan.FromSeconds(15));

        // Dá tempo de a segunda requisição chegar ao PATCH quando não existe trava. Com a trava de
        // transação, ela fica bloqueada antes disso e o prazo esgota sem sobreposição.
        var overlapWatch = DateTime.UtcNow.AddSeconds(1);
        while (scheduler.MaxConcurrentUpdates < 2 && DateTime.UtcNow < overlapWatch)
            await Task.Delay(20);
        scheduler.ReleaseFirstUpdate();

        var responses = await Task.WhenAll(first, second);
        foreach (var response in responses)
            await SchedulerHttp.ReadAsync(response);

        Assert.True(
            scheduler.MaxConcurrentUpdates == 1,
            "Contrato deploy-custo-zero / registration-openings: duas reconciliações concorrentes, em instâncias "
            + $"diferentes, chegaram ao Scheduler ao mesmo tempo (máximo observado: {scheduler.MaxConcurrentUpdates}). "
            + "A trava de transação no PostgreSQL (2.3) precisa serializar as reconciliações por instalação antes "
            + "de chamar o Scheduler.");

        var reread = await SchedulerHttp.ReadAsync(await firstAdmin.GetAsync(route));
        Assert.Equal("13:00", reread.GetProperty("monthlyOpenTime").GetString());

        var expectedCron = SchedulerContractDefaults.CronFor(reread.GetProperty("nextMonthlyOpensAt").GetDateTimeOffset());
        SchedulerContractDefaults.AssertCron(expectedCron, scheduler.LastSchedule,
            "a última reconciliação serializada");

        Assert.True(
            scheduler.Updates.Count >= 2,
            "Contrato .../registration-openings: as duas atualizações concorrentes deveriam chegar ao Scheduler "
            + $"depois de serializadas; houve {scheduler.Updates.Count}. Chamadas: {scheduler.DescribeCalls()}.");

        scheduler.AssertNoTriggerSecret(SchedulerContractDefaults.TriggerSecret);
        scheduler.AssertNoJobCreationOrDeletion();
        foreach (var update in scheduler.Updates)
            SchedulerAssertions.OnlySchedule(update);
    }

    /// <summary>
    /// Regressão do achado alto da rodada 2: no PostgreSQL o UPSERT de pendência precisa qualificar a
    /// coluna da expressão (o DO UPDATE enxerga a tabela alvo e EXCLUDED). Duas falhas externas seguidas
    /// exercitam dois UPSERTs sobre a linha única e provam que a geração cresce de forma durável no banco;
    /// a recuperação seguinte limpa a pendência sem zerar a geração.
    /// </summary>
    [Fact]
    public async Task Pending_upserts_grow_the_generation_in_postgres_and_recovery_clears_the_signal()
    {
        if (_firstAdmin is null || _scheduler is null)
        {
            _output.WriteLine(PostgresTestDatabase.SkipMessage);
            return;
        }

        var admin = _firstAdmin;
        var scheduler = _scheduler;
        // O cenário de serialização retém o primeiro PATCH; aqui ele não é necessário.
        scheduler.ReleaseFirstUpdate();

        var me = await SchedulerHttp.ReadAsync(await admin.GetAsync("/api/auth/me"));
        var groupId = me.GetProperty("memberships")[0].GetProperty("groupId").GetGuid();
        var route = $"/api/groups/{groupId}/registration-schedule";

        var first = await SchedulerHttp.ReadAsync(
            await admin.PutAsJsonAsync(route, SchedulerContractDefaults.Schedule(monthlyTime: "12:00")));
        SchedulerAssertions.SyncPending(first, pending: false, "a primeira agenda confirmada no PostgreSQL");

        var confirmed = await ReadSyncStateAsync();
        Assert.False(confirmed.Pending);
        Assert.Null(confirmed.Code);
        Assert.True(confirmed.Generation >= 1, "o UPSERT de abertura deveria ter criado a linha única com geração.");

        // Primeira falha externa: a pendência é marcada antes do I/O e marcada de novo ao falhar. Se a
        // coluna não estiver qualificada, o PostgreSQL responde 42702 e a requisição termina 500.
        scheduler.FailNextUpdates(1);
        var failedOnce = await SchedulerHttp.ReadAsync(
            await admin.PutAsJsonAsync(route, SchedulerContractDefaults.Schedule(monthlyTime: "12:10")));
        SchedulerAssertions.SyncPending(failedOnce, pending: true, "a primeira falha externa no PostgreSQL");

        var afterFirstFailure = await ReadSyncStateAsync();
        Assert.True(afterFirstFailure.Pending);
        Assert.Equal(SchedulerContractDefaults.PendingCode, afterFirstFailure.Code);
        Assert.Equal(confirmed.Generation + 2, afterFirstFailure.Generation);

        // Segunda falha externa: outro UPSERT na mesma linha única; a geração continua crescendo no banco.
        scheduler.FailNextUpdates(1);
        var failedTwice = await SchedulerHttp.ReadAsync(
            await admin.PutAsJsonAsync(route, SchedulerContractDefaults.Schedule(monthlyTime: "12:20")));
        SchedulerAssertions.SyncPending(failedTwice, pending: true, "a segunda falha externa no PostgreSQL");

        var afterSecondFailure = await ReadSyncStateAsync();
        Assert.True(afterSecondFailure.Pending);
        Assert.Equal(SchedulerContractDefaults.PendingCode, afterSecondFailure.Code);
        Assert.Equal(afterFirstFailure.Generation + 2, afterSecondFailure.Generation);

        // Recuperação: a reconciliação reaplica o cron e só limpa a geração que observou; a linha (e o
        // contador) permanece a mesma, sem recriar estado.
        var recovered = await SchedulerHttp.ReadAsync(
            await admin.PutAsJsonAsync(route, SchedulerContractDefaults.Schedule(monthlyTime: "12:30")));
        SchedulerAssertions.SyncPending(recovered, pending: false, "a recuperação depois das falhas no PostgreSQL");

        var afterRecovery = await ReadSyncStateAsync();
        Assert.False(afterRecovery.Pending);
        Assert.Null(afterRecovery.Code);
        Assert.Equal(afterSecondFailure.Generation + 1, afterRecovery.Generation);
        SchedulerContractDefaults.AssertCron(
            SchedulerContractDefaults.CronFor(
                SchedulerContractDefaults.MonthlyOpens.AddMinutes(30)),
            scheduler.LastSchedule,
            "o cron reaplicado depois da recuperação no PostgreSQL");
    }

    private async Task<(bool Pending, string? Code, long Generation)> ReadSyncStateAsync()
    {
        await using var scope = _firstHost!.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var state = await db.RegistrationScheduleSyncStates.AsNoTracking()
            .SingleAsync(item => item.Id == RegistrationScheduleSyncState.SingletonId);
        return (state.Pending, state.Code, state.Generation);
    }

    public async Task InitializeAsync()
    {
        _database = await PostgresTestDatabase.TryCreateAsync();
        if (_database is null) return;

        var database = _database;
        _scheduler = new SchedulerStub(holdFirstUpdateUntilReleased: true);
        var scheduler = _scheduler;
        _requestSignal = new RequestStartSignal();
        var requestSignal = _requestSignal;
        var clock = _clock;
        var connectionString = database.ConnectionString;

        WebApplicationFactory<Program> BuildHost() => _fixture.WithWebHostBuilder(builder =>
        {
            builder.UseSetting("Database:UseSqlite", "false");
            builder.UseSetting("ConnectionStrings:Default", connectionString);
            builder.UseSetting("Database:InitializeOnStartup", "true");
            SchedulerContractDefaults.Apply(builder);
            builder.ConfigureTestServices(services =>
            {
                services.Replace(ServiceDescriptor.Singleton<TimeProvider>(clock));
                services.AddSingleton<IHttpMessageHandlerBuilderFilter>(new SchedulerHandlerFilter(scheduler));
                services.AddSingleton(requestSignal);
                services.AddSingleton<IStartupFilter>(requestSignal);
            });
        });

        // As migrações rodam no start do primeiro host; o segundo sobe depois, sem corrida de migração.
        _firstHost = BuildHost();
        _firstAdmin = _firstHost.CreateClient();
        (await TestAuth.LoginAsync(_firstAdmin, SchedulerContractDefaults.AdminPhone)).EnsureSuccessStatusCode();

        _secondHost = BuildHost();
        _secondAdmin = _secondHost.CreateClient();
        (await TestAuth.LoginAsync(_secondAdmin, SchedulerContractDefaults.AdminPhone)).EnsureSuccessStatusCode();
    }

    public async Task DisposeAsync()
    {
        _scheduler?.ReleaseFirstUpdate();
        _firstAdmin?.Dispose();
        _secondAdmin?.Dispose();
        if (_firstHost is not null) await _firstHost.DisposeAsync();
        if (_secondHost is not null) await _secondHost.DisposeAsync();
        if (_database is not null) await _database.DisposeAsync();
    }
}
