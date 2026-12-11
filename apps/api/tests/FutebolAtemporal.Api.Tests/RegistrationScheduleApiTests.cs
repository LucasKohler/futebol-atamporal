using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FutebolAtemporal.Application.Matches;
using FutebolAtemporal.Infrastructure.Persistence;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace FutebolAtemporal.Api.Tests;

/// <summary>registration-openings: agenda semanal, materialização idempotente, aviso único, abrir agora e promoção configurável.</summary>
public class RegistrationScheduleApiTests : IClassFixture<WebApplicationFactory<Program>>, IAsyncLifetime
{
    private const string AdminPhone = "11999999999";
    private const string Reason = "Abertura antecipada pelo admin";
    // Sexta, 04/12/2026 12:00 em São Paulo.
    private static readonly DateTimeOffset Friday = new(2026, 12, 4, 15, 0, 0, TimeSpan.Zero);
    private static readonly DateTimeOffset NextKickoff = new(2026, 12, 10, 23, 0, 0, TimeSpan.Zero);
    private static readonly DateTimeOffset MonthlyOpens = new(2026, 12, 8, 15, 0, 0, TimeSpan.Zero);
    private static readonly DateTimeOffset CasualOpens = new(2026, 12, 9, 15, 0, 0, TimeSpan.Zero);

    private readonly TestClock _clock = new(Friday);
    private readonly WebApplicationFactory<Program> _host;

    public RegistrationScheduleApiTests(WebApplicationFactory<Program> fixture)
    {
        _host = fixture.WithWebHostBuilder(builder =>
        {
            builder.UseSetting("Database:UseSqlite", "true");
            builder.UseSetting("ConnectionStrings:Default", $"Data Source=schedule-{Guid.NewGuid():N}.db");
            builder.UseSetting("Seed:AdminPhone", AdminPhone);
            // O verificador periódico fica desligado: o teste chama o serviço quando quer.
            builder.UseSetting("RegistrationSchedule:WorkerEnabled", "false");
            builder.ConfigureTestServices(services => services.Replace(ServiceDescriptor.Singleton<TimeProvider>(_clock)));
        });
    }

    private static object Schedule(
        bool enabled = true,
        int casualDay = 3,
        string casualTime = "12:00",
        bool autoPromote = true,
        int limit = 14,
        string? title = "Pelada de quinta") => new
    {
        enabled, matchDay = 4, matchTime = "20:00", location = "Arena Pombal", title, playerLimit = limit,
        monthlyOpenDay = 2, monthlyOpenTime = "12:00", casualOpenDay = casualDay, casualOpenTime = casualTime,
        autoPromoteWaitlist = autoPromote,
    };

    [Fact]
    public async Task Admin_reads_and_saves_schedule_and_gets_next_occurrence()
    {
        var (admin, groupId) = await AdminAsync();
        var initial = await ReadAsync(await admin.GetAsync($"/api/groups/{groupId}/registration-schedule"));
        Assert.False(initial.GetProperty("enabled").GetBoolean());
        Assert.True(initial.GetProperty("autoPromoteWaitlist").GetBoolean());

        var saved = await ReadAsync(await admin.PutAsJsonAsync($"/api/groups/{groupId}/registration-schedule", Schedule()));
        Assert.True(saved.GetProperty("enabled").GetBoolean());
        Assert.Equal(NextKickoff, saved.GetProperty("nextStartsAt").GetDateTimeOffset());
        Assert.Equal(MonthlyOpens, saved.GetProperty("nextMonthlyOpensAt").GetDateTimeOffset());
        Assert.Equal(CasualOpens, saved.GetProperty("nextCasualOpensAt").GetDateTimeOffset());
        Assert.Equal("America/Sao_Paulo", saved.GetProperty("groupTimeZoneId").GetString());

        var reread = await ReadAsync(await admin.GetAsync($"/api/groups/{groupId}/registration-schedule"));
        Assert.Equal("Arena Pombal", reread.GetProperty("location").GetString());
    }

    [Fact]
    public async Task Next_match_inherits_the_custom_title_from_the_schedule()
    {
        var (admin, groupId) = await AdminAsync();
        var saved = await ReadAsync(await admin.PutAsJsonAsync($"/api/groups/{groupId}/registration-schedule", new
        {
            enabled = true, matchDay = 4, matchTime = "20:00", location = "Arena Pombal", title = "  Pelada dos Amigos  ",
            playerLimit = 14, monthlyOpenDay = 2, monthlyOpenTime = "12:00", casualOpenDay = 3, casualOpenTime = "12:00",
            autoPromoteWaitlist = true,
        }));
        Assert.Equal("Pelada dos Amigos", saved.GetProperty("title").GetString());

        var upcoming = await ReadAsync(await admin.GetAsync($"/api/matches/upcoming?groupId={groupId}"));
        Assert.Equal("Pelada dos Amigos", upcoming.GetProperty("match").GetProperty("title").GetString());
    }

    [Fact]
    public async Task Whitespace_only_schedule_title_becomes_null_in_schedule_and_next_match()
    {
        var (admin, groupId) = await AdminAsync();
        var saved = await ReadAsync(await admin.PutAsJsonAsync($"/api/groups/{groupId}/registration-schedule", Schedule(title: "   ")));
        Assert.Equal(JsonValueKind.Null, saved.GetProperty("title").ValueKind);

        var upcoming = await ReadAsync(await admin.GetAsync($"/api/matches/upcoming?groupId={groupId}"));
        Assert.Equal(JsonValueKind.Null, upcoming.GetProperty("match").GetProperty("title").ValueKind);
    }

    [Fact]
    public async Task Invalid_schedule_and_non_admin_are_refused()
    {
        var (admin, groupId) = await AdminAsync();
        var bad = await admin.PutAsJsonAsync($"/api/groups/{groupId}/registration-schedule", Schedule(casualDay: 1)); // segunda < terça
        Assert.Equal(HttpStatusCode.BadRequest, bad.StatusCode);
        Assert.Equal("invalid_registration_windows", (await bad.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString());

        var afterKickoff = await admin.PutAsJsonAsync($"/api/groups/{groupId}/registration-schedule", Schedule(casualDay: 4, casualTime: "21:00"));
        Assert.Equal(HttpStatusCode.BadRequest, afterKickoff.StatusCode);

        var (player, _) = await RegisterAsync("11977772001", "Jogador");
        Assert.Equal(HttpStatusCode.Forbidden, (await player.PutAsJsonAsync($"/api/groups/{groupId}/registration-schedule", Schedule())).StatusCode);
    }

    [Fact]
    public async Task Active_schedule_materializes_exactly_one_next_match_even_concurrently()
    {
        var (admin, groupId) = await AdminAsync();
        await ReadAsync(await admin.PutAsJsonAsync($"/api/groups/{groupId}/registration-schedule", Schedule(limit: 16)));

        var responses = await Task.WhenAll(Enumerable.Range(0, 5).Select(_ => admin.GetAsync($"/api/matches/upcoming?groupId={groupId}")));
        Assert.All(responses, r => Assert.Equal(HttpStatusCode.OK, r.StatusCode));

        var upcoming = await ReadAsync(responses[0]);
        var match = upcoming.GetProperty("match");
        Assert.Equal(NextKickoff, match.GetProperty("startsAt").GetDateTimeOffset());
        Assert.Equal("RegistrationOpen", match.GetProperty("status").GetString());
        Assert.Equal(16, match.GetProperty("playerLimit").GetInt32());
        Assert.Equal("Arena Pombal", match.GetProperty("location").GetString());
        var windows = upcoming.GetProperty("registrationWindows");
        Assert.True(windows.GetProperty("isConfigured").GetBoolean());
        Assert.Equal(MonthlyOpens, windows.GetProperty("monthlyOpensAt").GetDateTimeOffset());
        Assert.Equal(CasualOpens, windows.GetProperty("casualOpensAt").GetDateTimeOffset());

        await using var scope = _host.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        Assert.Equal(1, await db.Matches.CountAsync(m => m.GroupId == groupId));
    }

    [Fact]
    public async Task Completed_round_with_active_schedule_creates_the_following_week()
    {
        var (admin, groupId) = await AdminAsync();
        await ReadAsync(await admin.PutAsJsonAsync($"/api/groups/{groupId}/registration-schedule", Schedule()));
        await ReadAsync(await admin.GetAsync($"/api/matches/upcoming?groupId={groupId}"));

        await using (var scope = _host.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var m = await db.Matches.SingleAsync(x => x.GroupId == groupId);
            m.Status = Domain.Enums.MatchStatus.Completed;
            await db.SaveChangesAsync();
        }
        _clock.Now = NextKickoff.AddHours(3);

        var next = await ReadAsync(await admin.GetAsync($"/api/matches/upcoming?groupId={groupId}"));
        Assert.Equal(NextKickoff.AddDays(7), next.GetProperty("match").GetProperty("startsAt").GetDateTimeOffset());
    }

    [Fact]
    public async Task Inactive_schedule_creates_nothing()
    {
        var (admin, groupId) = await AdminAsync();
        await ReadAsync(await admin.PutAsJsonAsync($"/api/groups/{groupId}/registration-schedule", Schedule(enabled: false)));
        Assert.Equal(HttpStatusCode.NotFound, (await admin.GetAsync($"/api/matches/upcoming?groupId={groupId}")).StatusCode);

        await using var scope = _host.Services.CreateAsyncScope();
        Assert.Null(await scope.ServiceProvider.GetRequiredService<IRegistrationScheduleService>().EnsureNextMatchAsync(groupId));
        Assert.Equal(0, await scope.ServiceProvider.GetRequiredService<AppDbContext>().Matches.CountAsync(m => m.GroupId == groupId));
    }

    [Fact]
    public async Task Opening_notice_goes_once_per_window_to_its_audience()
    {
        var (admin, groupId) = await AdminAsync();
        var (monthly, monthlyId) = await RegisterAsync("11977772101", "Mensalista");
        var (casual, _) = await RegisterAsync("11977772102", "Avulso");
        Assert.Equal(HttpStatusCode.OK, (await admin.PostAsJsonAsync($"/api/groups/{groupId}/memberships", new { playerProfileId = monthlyId })).StatusCode);
        await ReadAsync(await admin.PutAsJsonAsync($"/api/groups/{groupId}/registration-schedule", Schedule()));
        var matchId = (await ReadAsync(await admin.GetAsync($"/api/matches/upcoming?groupId={groupId}"))).GetProperty("match").GetProperty("id").GetGuid();

        // Antes de abrir: nada.
        Assert.Equal(0, await NotifyAsync());
        Assert.Equal(0, await MatchOpenCountAsync(monthly, groupId, matchId));

        _clock.Now = MonthlyOpens.AddMinutes(1);
        Assert.Equal(1, await NotifyAsync());
        Assert.Equal(0, await NotifyAsync()); // repetido não reenvia
        Assert.Equal(1, await MatchOpenCountAsync(monthly, groupId, matchId));
        Assert.Equal(0, await MatchOpenCountAsync(casual, groupId, matchId));

        _clock.Now = CasualOpens.AddMinutes(1);
        Assert.Equal(1, await NotifyAsync());
        Assert.Equal(1, await MatchOpenCountAsync(casual, groupId, matchId));
        Assert.Equal(1, await MatchOpenCountAsync(monthly, groupId, matchId));
    }

    [Fact]
    public async Task Open_now_lets_casual_player_join_before_the_scheduled_window()
    {
        var (admin, groupId) = await AdminAsync();
        var (casual, _) = await RegisterAsync("11977772201", "Avulso");
        await ReadAsync(await admin.PutAsJsonAsync($"/api/groups/{groupId}/registration-schedule", Schedule()));
        var detail = await ReadAsync(await admin.GetAsync($"/api/matches/upcoming?groupId={groupId}"));
        var route = $"/api/matches/{detail.GetProperty("match").GetProperty("id").GetGuid()}";

        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await casual.PostAsync($"{route}/join", null)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await casual.PostAsJsonAsync($"{route}/open-now", new { reason = Reason })).StatusCode);

        var opened = await ReadAsync(await admin.PostAsJsonAsync($"{route}/open-now", new { reason = Reason, expectedVersion = detail.GetProperty("version").GetInt32() }));
        Assert.Equal(Friday, opened.GetProperty("registrationWindows").GetProperty("casualOpensAt").GetDateTimeOffset());

        var joined = await ReadAsync(await casual.PostAsync($"{route}/join", null));
        Assert.Equal("Confirmed", joined.GetProperty("myStatus").GetString());
    }

    [Theory]
    [InlineData(true, "Confirmed", 0)]
    [InlineData(false, "Waitlisted", 1)]
    public async Task Leaving_confirmed_player_promotes_queue_only_when_auto_promotion_is_on(bool autoPromote, string thirdStatus, int spotsLeft)
    {
        var (admin, groupId) = await AdminAsync();
        await ReadAsync(await admin.PutAsJsonAsync($"/api/groups/{groupId}/registration-schedule", Schedule(enabled: false, autoPromote: autoPromote)));
        var match = await ReadAsync(await admin.PostAsJsonAsync("/api/matches", new
        {
            groupId, title = "Limite 2", startsAt = Friday.AddDays(2), location = "Arena", playerLimit = 2, openRegistrations = true,
        }));
        var route = $"/api/matches/{match.GetProperty("id").GetGuid()}";
        var (p1, _) = await RegisterAsync("11977772301", "P1");
        var (p2, _) = await RegisterAsync("11977772302", "P2");
        var (p3, _) = await RegisterAsync("11977772303", "P3");
        foreach (var p in new[] { p1, p2, p3 }) await ReadAsync(await p.PostAsync($"{route}/join", null));
        Assert.Equal("Waitlisted", (await ReadAsync(await p3.GetAsync(route))).GetProperty("myStatus").GetString());

        await ReadAsync(await p1.PostAsync($"{route}/leave", null));

        var after = await ReadAsync(await p3.GetAsync(route));
        Assert.Equal(thirdStatus, after.GetProperty("myStatus").GetString());
        Assert.Equal(spotsLeft, after.GetProperty("match").GetProperty("spotsRemaining").GetInt32());
    }

    [Fact]
    public async Task New_player_joins_the_queue_when_auto_promotion_is_off_and_a_spot_is_open()
    {
        var (admin, groupId) = await AdminAsync();
        await ReadAsync(await admin.PutAsJsonAsync($"/api/groups/{groupId}/registration-schedule", Schedule(enabled: false, autoPromote: false)));
        var match = await ReadAsync(await admin.PostAsJsonAsync("/api/matches", new
        {
            groupId, title = "Fila com vaga", startsAt = Friday.AddDays(2), location = "Arena", playerLimit = 2, openRegistrations = true,
        }));
        var route = $"/api/matches/{match.GetProperty("id").GetGuid()}";
        var (p1, _) = await RegisterAsync("11977772401", "P1");
        var (p2, _) = await RegisterAsync("11977772402", "P2");
        var (p3, _) = await RegisterAsync("11977772403", "P3");
        foreach (var p in new[] { p1, p2, p3 }) await ReadAsync(await p.PostAsync($"{route}/join", null));

        // Sem promoção automática, a saída de um confirmado deixa a vaga livre e a fila intacta.
        await ReadAsync(await p1.PostAsync($"{route}/leave", null));
        Assert.Equal(1, (await ReadAsync(await p2.GetAsync(route))).GetProperty("match").GetProperty("spotsRemaining").GetInt32());

        // O novo inscrito não pode pegar a vaga à frente de quem já esperava: entra no fim da fila.
        var (p4, _) = await RegisterAsync("11977772404", "P4");
        var joined = await ReadAsync(await p4.PostAsync($"{route}/join", null));
        Assert.Equal("Waitlisted", joined.GetProperty("myStatus").GetString());
        Assert.Equal(2, joined.GetProperty("myWaitlistPosition").GetInt32());
        Assert.Equal(1, joined.GetProperty("match").GetProperty("spotsRemaining").GetInt32());
        var queue = joined.GetProperty("waitlist").EnumerateArray().Select(r => r.GetProperty("displayName").GetString()).ToList();
        Assert.Equal(new[] { "P3", "P4" }, queue);
    }

    private async Task<int> NotifyAsync()
    {
        await using var scope = _host.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<IRegistrationScheduleService>().NotifyDueOpeningsAsync();
    }

    private static async Task<int> MatchOpenCountAsync(HttpClient client, Guid groupId, Guid matchId)
    {
        var me = await ReadAsync(await client.GetAsync($"/api/notifications/me?groupId={groupId}"));
        return me.GetProperty("items").EnumerateArray()
            .Count(n => n.GetProperty("category").GetString() == "MatchOpen" && n.GetProperty("matchId").GetGuid() == matchId);
    }

    private async Task<(HttpClient Admin, Guid GroupId)> AdminAsync()
    {
        var admin = _host.CreateClient();
        (await TestAuth.LoginAsync(admin, AdminPhone)).EnsureSuccessStatusCode();
        var me = await ReadAsync(await admin.GetAsync("/api/auth/me"));
        return (admin, me.GetProperty("memberships")[0].GetProperty("groupId").GetGuid());
    }

    private async Task<(HttpClient Client, Guid Profile)> RegisterAsync(string phone, string name)
    {
        var client = _host.CreateClient();
        var registered = await ReadAsync(await client.PostAsJsonAsync("/api/auth/register", new { phone, displayName = name, password = TestAuth.Password }));
        return (client, registered.GetProperty("playerProfileId").GetGuid());
    }

    private static async Task<JsonElement> ReadAsync(HttpResponseMessage response)
    {
        if (!response.IsSuccessStatusCode)
            throw new InvalidOperationException($"{(int)response.StatusCode}: {await response.Content.ReadAsStringAsync()}");
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    public Task InitializeAsync() => Task.CompletedTask;
    public Task DisposeAsync() => _host.DisposeAsync().AsTask();

    private sealed class TestClock(DateTimeOffset now) : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = now;
        public override DateTimeOffset GetUtcNow() => Now;
    }
}
