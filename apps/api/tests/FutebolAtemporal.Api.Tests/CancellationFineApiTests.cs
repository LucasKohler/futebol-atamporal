using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace FutebolAtemporal.Api.Tests;

/// <summary>cancellation-fine: limite 17:00 e multa R$ 15,00; partida numa quinta futura às 20:00 (São Paulo).</summary>
public class CancellationFineApiTests : IClassFixture<WebApplicationFactory<Program>>, IAsyncLifetime
{
    private const string AdminPhone = "11999999999";
    private static readonly DateTimeOffset Kickoff = FutureThursdayKickoff();
    private static DateTimeOffset At(int h, int m) => new(Kickoff.Date.AddHours(h).AddMinutes(m), Kickoff.Offset);

    private static DateTimeOffset FutureThursdayKickoff()
    {
        // A consulta de pagamentos usa o relógio real, então o vencimento precisa estar no futuro.
        var nextWeek = DateTimeOffset.UtcNow.ToOffset(TimeSpan.FromHours(-3)).AddDays(7);
        var daysUntilThursday = (7 + (int)DayOfWeek.Thursday - (int)nextWeek.DayOfWeek) % 7;
        return new DateTimeOffset(nextWeek.Date.AddDays(daysUntilThursday).AddHours(20), nextWeek.Offset);
    }

    private readonly TestClock _clock = new(At(10, 0));
    private readonly WebApplicationFactory<Program> _host;

    public CancellationFineApiTests(WebApplicationFactory<Program> fixture)
    {
        _host = fixture.WithWebHostBuilder(builder =>
        {
            builder.UseSetting("Database:UseSqlite", "true");
            builder.UseSetting("ConnectionStrings:Default", $"Data Source=fine-{Guid.NewGuid():N}.db");
            builder.UseSetting("Seed:AdminPhone", AdminPhone);
            builder.UseSetting("MercadoPago:UseSandboxSimulator", "true");
            builder.UseSetting("MercadoPago:WebhookSecret", "whsec_futebol_test_secret_2026");
            builder.UseSetting("RegistrationSchedule:WorkerEnabled", "false");
            builder.ConfigureTestServices(services => services.Replace(ServiceDescriptor.Singleton<TimeProvider>(_clock)));
        });
    }

    private sealed record Scenario(HttpClient Admin, Guid GroupId, string Route, Guid MatchId);

    private async Task<Scenario> ScenarioAsync(bool fineEnabled = true, decimal amount = 15m, int playerLimit = 2)
    {
        var admin = _host.CreateClient();
        (await TestAuth.LoginAsync(admin, AdminPhone)).EnsureSuccessStatusCode();
        var groupId = (await ReadAsync(await admin.GetAsync("/api/auth/me"))).GetProperty("memberships")[0].GetProperty("groupId").GetGuid();
        await ReadAsync(await admin.PutAsJsonAsync($"/api/groups/{groupId}/registration-schedule", new
        {
            enabled = false, matchDay = 4, matchTime = "20:00", location = "Arena Pombal", title = "Pelada de quinta", playerLimit = 14,
            monthlyOpenDay = 2, monthlyOpenTime = "12:00", casualOpenDay = 3, casualOpenTime = "12:00", autoPromoteWaitlist = true,
            cancellationFineEnabled = fineEnabled, cancellationFineDeadline = "17:00", cancellationFineAmount = amount,
        }));
        var match = await ReadAsync(await admin.PostAsJsonAsync("/api/matches", new
        {
            groupId, title = "Pelada de quinta", startsAt = Kickoff, location = "Arena Pombal", playerLimit, openRegistrations = true,
        }));
        var id = match.GetProperty("id").GetGuid();
        return new Scenario(admin, groupId, $"/api/matches/{id}", id);
    }

    [Fact]
    public async Task Schedule_endpoint_saves_and_validates_fine_settings()
    {
        var s = await ScenarioAsync();
        var read = await ReadAsync(await s.Admin.GetAsync($"/api/groups/{s.GroupId}/registration-schedule"));
        Assert.True(read.GetProperty("cancellationFineEnabled").GetBoolean());
        Assert.Equal("17:00", read.GetProperty("cancellationFineDeadline").GetString());
        Assert.Equal(15m, read.GetProperty("cancellationFineAmount").GetDecimal());

        var bad = await s.Admin.PutAsJsonAsync($"/api/groups/{s.GroupId}/registration-schedule", new
        {
            enabled = false, matchDay = 4, matchTime = "20:00", location = "Arena", playerLimit = 14,
            monthlyOpenDay = 2, monthlyOpenTime = "12:00", casualOpenDay = 3, casualOpenTime = "12:00", autoPromoteWaitlist = true,
            cancellationFineEnabled = true, cancellationFineDeadline = "17:00", cancellationFineAmount = -5m,
        });
        Assert.Equal(HttpStatusCode.BadRequest, bad.StatusCode);
        Assert.Equal("invalid_fine_amount", (await bad.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString());
    }

    [Fact]
    public async Task Preview_then_fine_on_self_leave_after_deadline_and_pay_with_pix()
    {
        var s = await ScenarioAsync();
        var (p1, _) = await JoinAsync(s, "11977773001");
        var (p2, _) = await JoinAsync(s, "11977773002");

        _clock.Now = At(16, 59);
        Assert.Equal(JsonValueKind.Null, (await ReadAsync(await p1.GetAsync(s.Route))).GetProperty("leaveFineAmount").ValueKind);

        _clock.Now = At(17, 10);
        Assert.Equal(15m, (await ReadAsync(await p1.GetAsync(s.Route))).GetProperty("leaveFineAmount").GetDecimal());

        await ReadAsync(await p1.PostAsync($"{s.Route}/leave", null));
        var fines = (await MyPaymentsAsync(p1, s.GroupId)).GetProperty("fines");
        Assert.Equal(1, fines.GetArrayLength());
        var fine = fines[0];
        Assert.Equal(15m, fine.GetProperty("amount").GetDecimal());
        Assert.Equal("Pending", fine.GetProperty("status").GetString());
        Assert.Equal(At(23, 59).AddSeconds(59).ToUniversalTime(), fine.GetProperty("dueAt").GetDateTimeOffset());
        var fineId = fine.GetProperty("fineId").GetGuid();

        // Só o dono (ou admin) gera o Pix da multa.
        Assert.Equal(HttpStatusCode.Forbidden, (await p2.PostAsync($"/api/payments/multas/{fineId}/pix", null)).StatusCode);
        var pix = await ReadAsync(await p1.PostAsync($"/api/payments/multas/{fineId}/pix", null));
        Assert.Equal("Pending", pix.GetProperty("status").GetString());
        Assert.Equal(15m, pix.GetProperty("amount").GetDecimal());

        await ReadAsync(await s.Admin.PostAsync($"/api/payments/pix/{pix.GetProperty("id").GetGuid()}/simulate-approve", null));
        var paid = (await MyPaymentsAsync(p1, s.GroupId)).GetProperty("fines")[0];
        Assert.Equal("Paid", paid.GetProperty("status").GetString());
    }

    [Fact]
    public async Task No_fine_before_deadline_from_waitlist_on_admin_removal_or_when_disabled()
    {
        var s = await ScenarioAsync();
        var (p1, _) = await JoinAsync(s, "11977773101");
        var (_, p2Id) = await JoinAsync(s, "11977773102");
        var (p3, _) = await JoinAsync(s, "11977773103"); // fila (limite 2)
        Assert.Equal("Waitlisted", (await ReadAsync(await p3.GetAsync(s.Route))).GetProperty("myStatus").GetString());

        _clock.Now = At(16, 30);
        await ReadAsync(await p1.PostAsync($"{s.Route}/leave", null)); // antes do limite; p3 é promovido
        _clock.Now = At(18, 0);
        await ReadAsync(await s.Admin.PostAsync($"{s.Route}/registrations/{p2Id}/remove", null)); // admin remove

        Assert.Equal(0, (await MyPaymentsAsync(p1, s.GroupId)).GetProperty("fines").GetArrayLength());
        Assert.Empty(await AdminFinesAsync(s));
    }

    [Fact]
    public async Task Disabled_fine_never_charges()
    {
        var s = await ScenarioAsync(fineEnabled: false);
        var (p1, _) = await JoinAsync(s, "11977773201");
        _clock.Now = At(18, 0);
        Assert.Equal(JsonValueKind.Null, (await ReadAsync(await p1.GetAsync(s.Route))).GetProperty("leaveFineAmount").ValueKind);
        await ReadAsync(await p1.PostAsync($"{s.Route}/leave", null));
        Assert.Equal(0, (await MyPaymentsAsync(p1, s.GroupId)).GetProperty("fines").GetArrayLength());
    }

    [Fact]
    public async Task Switch_slot_from_confirmed_to_waitlist_after_fine_deadline_charges_fine()
    {
        var s = await ScenarioAsync();
        var (p1, _) = await JoinAsync(s, "11977773401");
        var (p2, _) = await JoinAsync(s, "11977773402");
        var (gk, gkId) = await JoinGoalkeeperAsync(s, "11977773403");
        Assert.Equal("Confirmed", (await ReadAsync(await gk.GetAsync(s.Route))).GetProperty("myStatus").GetString());

        _clock.Now = At(17, 10);
        var switched = await ReadAsync(await gk.PostAsJsonAsync($"{s.Route}/join", new { slot = "Line", switchSlot = true }));
        Assert.Equal("Waitlisted", switched.GetProperty("myStatus").GetString());
        Assert.Equal("Line", switched.GetProperty("mySlot").GetString());

        var fine = Assert.Single(await AdminFinesAsync(s));
        Assert.Equal(gkId, fine.GetProperty("playerProfileId").GetGuid());
        Assert.Equal(15m, fine.GetProperty("amount").GetDecimal());
    }

    [Fact]
    public async Task Switch_slot_from_confirmed_to_confirmed_after_fine_deadline_does_not_charge_fine()
    {
        var s = await ScenarioAsync(playerLimit: 3);
        await JoinAsync(s, "11977773501");
        await JoinAsync(s, "11977773502");
        var (gk, _) = await JoinGoalkeeperAsync(s, "11977773503");

        _clock.Now = At(17, 10);
        var switched = await ReadAsync(await gk.PostAsJsonAsync($"{s.Route}/join", new { slot = "Line", switchSlot = true }));
        Assert.Equal("Confirmed", switched.GetProperty("myStatus").GetString());
        Assert.Equal("Line", switched.GetProperty("mySlot").GetString());
        Assert.Empty(await AdminFinesAsync(s));
    }

    [Fact]
    public async Task Admin_waives_fine_with_reason_and_it_stops_charging()
    {
        var s = await ScenarioAsync();
        var (p1, _) = await JoinAsync(s, "11977773301");
        _clock.Now = At(19, 0);
        await ReadAsync(await p1.PostAsync($"{s.Route}/leave", null));
        var fineId = (await AdminFinesAsync(s)).Single().GetProperty("fineId").GetGuid();

        Assert.Equal(HttpStatusCode.Forbidden, (await p1.PostAsJsonAsync($"/api/groups/{s.GroupId}/fines/{fineId}/waive", new { reason = "Teste" })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await s.Admin.PostAsJsonAsync($"/api/groups/{s.GroupId}/fines/{fineId}/waive", new { reason = "" })).StatusCode);

        var waived = await ReadAsync(await s.Admin.PostAsJsonAsync($"/api/groups/{s.GroupId}/fines/{fineId}/waive", new { reason = "Avisou com antecedência no grupo" }));
        Assert.Equal("Exempt", waived.GetProperty("status").GetString());
        Assert.Equal("Avisou com antecedência no grupo", waived.GetProperty("waiverReason").GetString());

        Assert.Equal("Exempt", (await MyPaymentsAsync(p1, s.GroupId)).GetProperty("fines")[0].GetProperty("status").GetString());
        Assert.NotEqual(HttpStatusCode.OK, (await p1.PostAsync($"/api/payments/multas/{fineId}/pix", null)).StatusCode);
    }

    private async Task<(HttpClient Client, Guid Profile)> JoinAsync(Scenario s, string phone)
    {
        var client = _host.CreateClient();
        var reg = await ReadAsync(await client.PostAsJsonAsync("/api/auth/register", new { phone, displayName = $"Jogador {phone[^3..]}", password = TestAuth.Password }));
        await ReadAsync(await client.PostAsync($"{s.Route}/join", null));
        return (client, reg.GetProperty("playerProfileId").GetGuid());
    }

    private async Task<(HttpClient Client, Guid Profile)> JoinGoalkeeperAsync(Scenario s, string phone)
    {
        var client = _host.CreateClient();
        var reg = await ReadAsync(await client.PostAsJsonAsync("/api/auth/register", new { phone, displayName = $"Goleiro {phone[^3..]}", password = TestAuth.Password }));
        var profileId = reg.GetProperty("playerProfileId").GetGuid();
        (await s.Admin.PutAsJsonAsync($"/api/groups/{s.GroupId}/players/{profileId}/ratings",
            new { lineRating = 5m, canPlayGoalkeeper = true, goalkeeperRating = 7m })).EnsureSuccessStatusCode();
        await ReadAsync(await client.PostAsJsonAsync($"{s.Route}/join", new { slot = "Goalkeeper" }));
        return (client, profileId);
    }

    private static async Task<JsonElement> MyPaymentsAsync(HttpClient c, Guid groupId)
        => await ReadAsync(await c.GetAsync($"/api/groups/{groupId}/my-payments"));

    private static async Task<List<JsonElement>> AdminFinesAsync(Scenario s)
        => (await ReadAsync(await s.Admin.GetAsync($"/api/groups/{s.GroupId}/matches/{s.MatchId}/fines"))).EnumerateArray().ToList();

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
