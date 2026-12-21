using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FutebolAtemporal.Domain.Entities;
using FutebolAtemporal.Domain.Enums;
using FutebolAtemporal.Infrastructure.Persistence;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace FutebolAtemporal.Api.Tests;

public class MatchesIntegrationTests : IClassFixture<WebApplicationFactory<Program>>
{
    private const string AdminPhone = "11999999999";
    private const string Reason = "Ajuste operacional da rodada";

    private static readonly DateTimeOffset Monthly = new(2026, 11, 28, 15, 0, 0, TimeSpan.Zero);
    private static readonly DateTimeOffset Casual = Monthly.AddHours(2);

    private readonly TestClock _clock = new(Monthly.AddSeconds(-1));
    private readonly WebApplicationFactory<Program> _host;

    public MatchesIntegrationTests(WebApplicationFactory<Program> fixture)
    {
        _host = fixture.WithWebHostBuilder(builder =>
        {
            builder.UseSetting("Database:UseSqlite", "true");
            builder.UseSetting("ConnectionStrings:Default", $"Data Source=matches-integration-{Guid.NewGuid():N}.db");
            builder.UseSetting("Seed:AdminPhone", AdminPhone);
            builder.ConfigureTestServices(services => services.Replace(ServiceDescriptor.Singleton<TimeProvider>(_clock)));
        });
    }

    private HttpClient NewClient() => _host.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });

    private static async Task<JsonElement> JsonAsync(HttpResponseMessage response)
        => await response.Content.ReadFromJsonAsync<JsonElement>();

    private static async Task<JsonElement> ReadAsync(HttpResponseMessage response)
    {
        if (!response.IsSuccessStatusCode)
            throw new HttpRequestException($"{(int)response.StatusCode}: {await response.Content.ReadAsStringAsync()}");
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    private async Task<(HttpClient Admin, Guid GroupId, Guid AdminProfileId)> AdminAsync()
    {
        var admin = NewClient();
        var login = await ReadAsync(await TestAuth.LoginAsync(admin, AdminPhone));
        var membership = login.GetProperty("memberships")[0];
        return (admin, membership.GetProperty("groupId").GetGuid(), login.GetProperty("playerProfileId").GetGuid());
    }

    private async Task<(HttpClient Client, Guid ProfileId)> RegisterAsync(string phone, string name)
    {
        var client = NewClient();
        var registered = await ReadAsync(await client.PostAsJsonAsync("/api/auth/register",
            new { phone, displayName = name, password = TestAuth.Password }));
        return (client, registered.GetProperty("playerProfileId").GetGuid());
    }

    private static async Task RateAsync(HttpClient admin, Guid groupId, Guid profileId,
        bool canPlayGoalkeeper, decimal? goalkeeperRating, string? primaryRole = null, decimal lineRating = 5m)
    {
        var body = new Dictionary<string, object?>
        {
            ["lineRating"] = lineRating,
            ["canPlayGoalkeeper"] = canPlayGoalkeeper,
            ["goalkeeperRating"] = goalkeeperRating
        };
        if (primaryRole is not null) body["primaryRole"] = primaryRole;
        await ReadAsync(await admin.PutAsJsonAsync($"/api/groups/{groupId}/players/{profileId}/ratings", body));
    }

    private static async Task<JsonElement> CreateMatchAsync(
        HttpClient admin, Guid groupId, string title, DateTimeOffset startsAt,
        int? playerLimit = null, int? goalkeeperLimit = null)
    {
        var body = new Dictionary<string, object?>
        {
            ["groupId"] = groupId,
            ["title"] = title,
            ["startsAt"] = startsAt,
            ["location"] = "Arena",
            ["openRegistrations"] = true
        };
        if (playerLimit is not null) body["playerLimit"] = playerLimit;
        if (goalkeeperLimit is not null) body["goalkeeperLimit"] = goalkeeperLimit;
        return await ReadAsync(await admin.PostAsJsonAsync("/api/matches", body));
    }

    private static Task<HttpResponseMessage> JoinAsync(HttpClient client, Guid matchId, string? slot = null, bool switchSlot = false)
    {
        var body = new Dictionary<string, object?>
        {
            ["slot"] = slot,
            ["switchSlot"] = switchSlot
        };
        return client.PostAsJsonAsync($"/api/matches/{matchId}/join", body);
    }

    private static Task<HttpResponseMessage> AdminEnrollAsync(
        HttpClient admin, Guid matchId, Guid profileId, string placement, int expectedVersion, string? slot = null)
    {
        var body = new Dictionary<string, object?>
        {
            ["playerProfileId"] = profileId,
            ["placement"] = placement,
            ["expectedVersion"] = expectedVersion,
            ["reason"] = Reason
        };
        if (slot is not null) body["slot"] = slot;
        return admin.PostAsJsonAsync($"/api/matches/{matchId}/registrations/admin-enroll", body);
    }

    private static Guid[] Ids(JsonElement detail, string list)
        => detail.GetProperty(list).EnumerateArray().Select(r => r.GetProperty("playerProfileId").GetGuid()).ToArray();

    private static Guid[] Sorted(params Guid[] ids) => ids.OrderBy(id => id).ToArray();
    private static Guid[] SortedIds(JsonElement detail, string list) => Ids(detail, list).OrderBy(id => id).ToArray();

    private static int Version(JsonElement detail) => detail.GetProperty("version").GetInt32();

    [Fact]
    public async Task Create_uses_group_defaults_and_custom_limits_and_group_settings_expose_defaults()
    {
        var (admin, groupId, _) = await AdminAsync();
        using (var scope = _host.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var group = await db.FootballGroups.FirstAsync(g => g.Id == groupId);
            group.SettingsJson = "{}";
            await db.SaveChangesAsync();
        }

        var defaults = await CreateMatchAsync(admin, groupId, "Padrão", Casual.AddHours(6));
        Assert.Equal(21, defaults.GetProperty("playerLimit").GetInt32());
        Assert.Equal(4, defaults.GetProperty("goalkeeperLimit").GetInt32());
        Assert.Equal(0, defaults.GetProperty("confirmedCount").GetInt32());
        Assert.Equal(0, defaults.GetProperty("goalkeeperConfirmedCount").GetInt32());
        Assert.Equal(0, defaults.GetProperty("waitlistCount").GetInt32());
        Assert.Equal(0, defaults.GetProperty("goalkeeperWaitlistCount").GetInt32());
        Assert.Equal(21, defaults.GetProperty("spotsRemaining").GetInt32());
        Assert.Equal(4, defaults.GetProperty("goalkeeperSpotsRemaining").GetInt32());

        var custom = await CreateMatchAsync(admin, groupId, "Custom", Casual.AddHours(8), playerLimit: 10, goalkeeperLimit: 2);
        Assert.Equal(10, custom.GetProperty("playerLimit").GetInt32());
        Assert.Equal(2, custom.GetProperty("goalkeeperLimit").GetInt32());

        var settings = await ReadAsync(await admin.GetAsync($"/api/groups/{groupId}/payments/settings"));
        Assert.Equal(21, settings.GetProperty("defaultPlayerLimit").GetInt32());
        Assert.Equal(4, settings.GetProperty("defaultGoalkeeperLimit").GetInt32());
    }

    [Fact]
    public async Task Goalkeeper_list_and_queue_are_separate_and_promotion_is_slot_scoped()
    {
        var (admin, groupId, _) = await AdminAsync();
        var match = await CreateMatchAsync(admin, groupId, "Slots", Casual.AddHours(6), playerLimit: 2, goalkeeperLimit: 1);
        var matchId = match.GetProperty("id").GetGuid();

        var (g1, g1Id) = await RegisterAsync("11988881001", "Goleiro 1");
        var (g2, g2Id) = await RegisterAsync("11988881002", "Goleiro 2");
        var (l1, l1Id) = await RegisterAsync("11988881003", "Linha 1");
        var (l2, l2Id) = await RegisterAsync("11988881004", "Linha 2");
        var (l3, l3Id) = await RegisterAsync("11988881005", "Linha 3");
        await RateAsync(admin, groupId, g1Id, true, 7m, primaryRole: "Goalkeeper");
        await RateAsync(admin, groupId, g2Id, true, 8m);

        var g1Join = await ReadAsync(await JoinAsync(g1, matchId, "Goalkeeper"));
        Assert.Equal("Goalkeeper", g1Join.GetProperty("mySlot").GetString());
        Assert.Equal("Confirmed", g1Join.GetProperty("myStatus").GetString());
        Assert.Equal([g1Id], Ids(g1Join, "goalkeeperConfirmed"));
        Assert.Empty(Ids(g1Join, "confirmed"));
        Assert.Empty(Ids(g1Join, "waitlist"));
        var g1Item = g1Join.GetProperty("goalkeeperConfirmed")[0];
        Assert.True(g1Item.GetProperty("canPlayGoalkeeper").GetBoolean());
        Assert.Equal("Goalkeeper", g1Item.GetProperty("primaryRole").GetString());
        Assert.Equal(JsonValueKind.Null, g1Item.GetProperty("goalkeeperRating").ValueKind);
        Assert.Equal("Goalkeeper", g1Item.GetProperty("slot").GetString());

        var g2Join = await ReadAsync(await JoinAsync(g2, matchId, "Goalkeeper"));
        Assert.Equal([g2Id], Ids(g2Join, "goalkeeperWaitlist"));
        Assert.Equal(1, g2Join.GetProperty("goalkeeperWaitlist")[0].GetProperty("waitlistPosition").GetInt32());
        Assert.Equal("Line", g2Join.GetProperty("goalkeeperWaitlist")[0].GetProperty("primaryRole").GetString());

        await ReadAsync(await JoinAsync(l1, matchId));
        await ReadAsync(await JoinAsync(l2, matchId));
        var l3Join = await ReadAsync(await JoinAsync(l3, matchId));
        Assert.Equal(Sorted(l1Id, l2Id), SortedIds(l3Join, "confirmed"));
        Assert.Equal([l3Id], Ids(l3Join, "waitlist"));
        Assert.Equal([g2Id], Ids(l3Join, "goalkeeperWaitlist"));
        Assert.Equal([g1Id], Ids(l3Join, "goalkeeperConfirmed"));

        var matchDto = l3Join.GetProperty("match");
        Assert.Equal(2, matchDto.GetProperty("confirmedCount").GetInt32());
        Assert.Equal(1, matchDto.GetProperty("waitlistCount").GetInt32());
        Assert.Equal(0, matchDto.GetProperty("spotsRemaining").GetInt32());
        Assert.Equal(1, matchDto.GetProperty("goalkeeperConfirmedCount").GetInt32());
        Assert.Equal(1, matchDto.GetProperty("goalkeeperWaitlistCount").GetInt32());
        Assert.Equal(0, matchDto.GetProperty("goalkeeperSpotsRemaining").GetInt32());

        // Goleiro confirmado sai: só a fila de goleiros promove; linha e sua fila ficam intactas.
        var afterG1Leave = await ReadAsync(await g1.PostAsync($"/api/matches/{matchId}/leave", null));
        Assert.Equal([g2Id], Ids(afterG1Leave, "goalkeeperConfirmed"));
        Assert.Empty(Ids(afterG1Leave, "goalkeeperWaitlist"));
        Assert.Equal(Sorted(l1Id, l2Id), SortedIds(afterG1Leave, "confirmed"));
        Assert.Equal([l3Id], Ids(afterG1Leave, "waitlist"));

        // Jogador de linha sai: só a fila de linha promove; goleiro confirmado continua.
        var afterL1Leave = await ReadAsync(await l1.PostAsync($"/api/matches/{matchId}/leave", null));
        Assert.Equal(Sorted(l2Id, l3Id), SortedIds(afterL1Leave, "confirmed"));
        Assert.Empty(Ids(afterL1Leave, "waitlist"));
        Assert.Equal([g2Id], Ids(afterL1Leave, "goalkeeperConfirmed"));
    }

    [Fact]
    public async Task Join_and_admin_enroll_goalkeeper_require_aptitude()
    {
        var (admin, groupId, _) = await AdminAsync();
        var match = await CreateMatchAsync(admin, groupId, "Aptidao", Casual.AddHours(6), playerLimit: 2, goalkeeperLimit: 1);
        var matchId = match.GetProperty("id").GetGuid();
        var (player, playerId) = await RegisterAsync("11988881011", "Sem Gol");

        var denied = await JoinAsync(player, matchId, "Goalkeeper");
        Assert.Equal(HttpStatusCode.BadRequest, denied.StatusCode);
        var problem = await JsonAsync(denied);
        Assert.Equal("not_goalkeeper_eligible", problem.GetProperty("code").GetString());
        Assert.Contains("apto", problem.GetProperty("detail").GetString());

        var detail = await ReadAsync(await admin.GetAsync($"/api/matches/{matchId}"));
        var adminDenied = await AdminEnrollAsync(admin, matchId, playerId, "Confirmed", Version(detail), "Goalkeeper");
        Assert.Equal(HttpStatusCode.BadRequest, adminDenied.StatusCode);
        Assert.Equal("not_goalkeeper_eligible", (await JsonAsync(adminDenied)).GetProperty("code").GetString());
        Assert.Empty(Ids(await ReadAsync(await admin.GetAsync($"/api/matches/{matchId}")), "goalkeeperConfirmed"));

        // Inscrição de exceção válida do admin no slot de goleiro respeita a capacidade do slot.
        var (gk1, gk1Id) = await RegisterAsync("11988881012", "Goleiro Admin 1");
        var (gk2, gk2Id) = await RegisterAsync("11988881013", "Goleiro Admin 2");
        await RateAsync(admin, groupId, gk1Id, true, 6m);
        await RateAsync(admin, groupId, gk2Id, true, 6m);
        var enrolled = await ReadAsync(await AdminEnrollAsync(admin, matchId, gk1Id, "Confirmed", Version(detail), "Goalkeeper"));
        Assert.Equal([gk1Id], Ids(enrolled, "goalkeeperConfirmed"));
        Assert.Empty(Ids(enrolled, "confirmed"));
        var waitlisted = await ReadAsync(await AdminEnrollAsync(admin, matchId, gk2Id, "Auto", Version(enrolled), "Goalkeeper"));
        Assert.Equal([gk2Id], Ids(waitlisted, "goalkeeperWaitlist"));
        Assert.Empty(Ids(waitlisted, "waitlist"));
    }

    [Fact]
    public async Task Player_has_one_list_at_a_time_and_switch_slot_is_atomic_with_old_slot_rebalance()
    {
        var (admin, groupId, _) = await AdminAsync();
        var match = await CreateMatchAsync(admin, groupId, "Troca", Casual.AddHours(6), playerLimit: 2, goalkeeperLimit: 1);
        var matchId = match.GetProperty("id").GetGuid();
        var (p, pId) = await RegisterAsync("11988881021", "Polivalente");
        var (q, qId) = await RegisterAsync("11988881022", "Linha Fila");
        var (s, sId) = await RegisterAsync("11988881024", "Linha Confirmada");
        var (r, rId) = await RegisterAsync("11988881023", "Goleiro Confirmado");
        await RateAsync(admin, groupId, pId, true, 7m);
        await RateAsync(admin, groupId, rId, true, 7m);

        await ReadAsync(await JoinAsync(p, matchId, "Line"));
        await ReadAsync(await JoinAsync(s, matchId, "Line"));
        await ReadAsync(await JoinAsync(q, matchId, "Line"));
        await ReadAsync(await JoinAsync(r, matchId, "Goalkeeper"));

        var denied = await JoinAsync(p, matchId, "Goalkeeper");
        Assert.Equal(HttpStatusCode.BadRequest, denied.StatusCode);
        var deniedBody = await JsonAsync(denied);
        Assert.Equal("already_registered_other_slot", deniedBody.GetProperty("code").GetString());
        var beforeSwitch = await ReadAsync(await admin.GetAsync($"/api/matches/{matchId}"));
        Assert.Equal(Sorted(pId, sId), SortedIds(beforeSwitch, "confirmed"));
        Assert.Equal([qId], Ids(beforeSwitch, "waitlist"));
        Assert.Equal([rId], Ids(beforeSwitch, "goalkeeperConfirmed"));
        Assert.Empty(Ids(beforeSwitch, "goalkeeperWaitlist"));

        var switched = await ReadAsync(await JoinAsync(p, matchId, "Goalkeeper", switchSlot: true));
        // Saída da linha promoveu a fila de linha; no gol cheio, o jogador entrou na fila de goleiros.
        Assert.Equal(Sorted(sId, qId), SortedIds(switched, "confirmed"));
        Assert.Empty(Ids(switched, "waitlist"));
        Assert.Equal([rId], Ids(switched, "goalkeeperConfirmed"));
        Assert.Equal([pId], Ids(switched, "goalkeeperWaitlist"));
        Assert.Equal("Goalkeeper", switched.GetProperty("mySlot").GetString());
        Assert.Equal("Waitlisted", switched.GetProperty("myStatus").GetString());
        Assert.Equal(1, switched.GetProperty("myWaitlistPosition").GetInt32());

        // Trocar de volta para a linha (cheia) também remove atomicamente da fila de goleiros.
        var back = await ReadAsync(await JoinAsync(p, matchId, "Line", switchSlot: true));
        Assert.Equal(Sorted(sId, qId), SortedIds(back, "confirmed"));
        Assert.Equal([pId], Ids(back, "waitlist"));
        Assert.Equal([rId], Ids(back, "goalkeeperConfirmed"));
        Assert.Empty(Ids(back, "goalkeeperWaitlist"));
        Assert.Equal("Line", back.GetProperty("mySlot").GetString());
    }

    [Fact]
    public async Task Goalkeeper_join_obeys_monthly_and_casual_windows()
    {
        var (admin, groupId, _) = await AdminAsync();
        var match = await CreateMatchAsync(admin, groupId, "Janelas", Casual.AddHours(6), playerLimit: 2, goalkeeperLimit: 1);
        var matchId = match.GetProperty("id").GetGuid();
        var route = $"/api/matches/{matchId}";

        var detail = await ReadAsync(await admin.GetAsync(route));
        await ReadAsync(await admin.PutAsJsonAsync($"{route}/registration-windows", new
        {
            monthlyOpensAt = Monthly,
            casualOpensAt = Casual,
            expectedVersion = Version(detail),
            reason = Reason
        }));

        var (monthlyGk, monthlyGkId) = await RegisterAsync("11988881031", "Mensalista Gol");
        var (casualGk, casualGkId) = await RegisterAsync("11988881032", "Avulso Gol");
        await RateAsync(admin, groupId, monthlyGkId, true, 7m);
        await RateAsync(admin, groupId, casualGkId, true, 7m);
        using (var scope = _host.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.MonthlyMemberships.Add(new MonthlyMembership
            {
                Id = Guid.NewGuid(),
                GroupId = groupId,
                PlayerProfileId = monthlyGkId,
                Status = MonthlyMembershipStatus.Active
            });
            await db.SaveChangesAsync();
        }

        _clock.Now = Monthly;
        var denied = await JoinAsync(casualGk, matchId, "Goalkeeper");
        Assert.Equal(HttpStatusCode.UnprocessableEntity, denied.StatusCode);
        Assert.Equal("casual_window_not_open", (await JsonAsync(denied)).GetProperty("code").GetString());

        var early = await ReadAsync(await JoinAsync(monthlyGk, matchId, "Goalkeeper"));
        Assert.Equal([monthlyGkId], Ids(early, "goalkeeperConfirmed"));
        Assert.Equal("Goalkeeper", early.GetProperty("mySlot").GetString());

        _clock.Now = Casual;
        var late = await ReadAsync(await JoinAsync(casualGk, matchId, "Goalkeeper"));
        Assert.Equal([monthlyGkId], Ids(late, "goalkeeperConfirmed"));
        Assert.Equal([casualGkId], Ids(late, "goalkeeperWaitlist"));
    }

    [Fact]
    public async Task Update_goalkeeper_limit_rebalances_only_goalkeeper_slot()
    {
        var (admin, groupId, _) = await AdminAsync();
        var match = await CreateMatchAsync(admin, groupId, "Limite Gol", Casual.AddHours(6), playerLimit: 2, goalkeeperLimit: 1);
        var matchId = match.GetProperty("id").GetGuid();
        var route = $"/api/matches/{matchId}";
        var (gk1, gk1Id) = await RegisterAsync("11988881041", "Gol 1");
        var (gk2, gk2Id) = await RegisterAsync("11988881042", "Gol 2");
        var (line1, line1Id) = await RegisterAsync("11988881043", "Linha 1");
        var (line2, line2Id) = await RegisterAsync("11988881044", "Linha 2");
        var (line3, line3Id) = await RegisterAsync("11988881045", "Linha 3");
        await RateAsync(admin, groupId, gk1Id, true, 6m);
        await RateAsync(admin, groupId, gk2Id, true, 6m);
        await ReadAsync(await JoinAsync(gk1, matchId, "Goalkeeper"));
        await ReadAsync(await JoinAsync(gk2, matchId, "Goalkeeper"));
        await ReadAsync(await JoinAsync(line1, matchId));
        await ReadAsync(await JoinAsync(line2, matchId));
        await ReadAsync(await JoinAsync(line3, matchId));

        var update = await ReadAsync(await admin.PutAsJsonAsync(route, new
        {
            title = "Limite Gol",
            startsAt = Casual.AddHours(6),
            location = "Arena",
            playerLimit = 2,
            goalkeeperLimit = 2,
            notes = "Mais goleiros"
        }));
        Assert.Equal(2, update.GetProperty("goalkeeperLimit").GetInt32());
        Assert.Equal(2, update.GetProperty("goalkeeperConfirmedCount").GetInt32());
        Assert.Equal(0, update.GetProperty("goalkeeperWaitlistCount").GetInt32());
        Assert.Equal(2, update.GetProperty("confirmedCount").GetInt32());
        Assert.Equal(1, update.GetProperty("waitlistCount").GetInt32());

        var updated = await ReadAsync(await admin.GetAsync(route));
        Assert.Equal(Sorted(gk1Id, gk2Id), SortedIds(updated, "goalkeeperConfirmed"));
        Assert.Empty(Ids(updated, "goalkeeperWaitlist"));
        Assert.Equal(Sorted(line1Id, line2Id), SortedIds(updated, "confirmed"));
        Assert.Equal([line3Id], Ids(updated, "waitlist"));
    }

    [Fact]
    public async Task Primary_role_goalkeeper_requires_aptitude_and_is_exposed_in_player_and_roster_contracts()
    {
        var (admin, groupId, _) = await AdminAsync();
        var (player, playerId) = await RegisterAsync("11988881051", "Funcao Gol");

        var rejected = await admin.PutAsJsonAsync($"/api/groups/{groupId}/players/{playerId}/ratings",
            new { lineRating = 5m, canPlayGoalkeeper = false, goalkeeperRating = (decimal?)null, primaryRole = "Goalkeeper" });
        Assert.Equal(HttpStatusCode.BadRequest, rejected.StatusCode);
        Assert.Contains("apto", (await JsonAsync(rejected)).GetProperty("detail").GetString());

        var listedBefore = await ReadAsync(await admin.GetAsync($"/api/groups/{groupId}/players"));
        var beforeItem = listedBefore.EnumerateArray().Single(p => p.GetProperty("playerProfileId").GetGuid() == playerId);
        Assert.Equal("Line", beforeItem.GetProperty("primaryRole").GetString());

        var accepted = await ReadAsync(await admin.PutAsJsonAsync($"/api/groups/{groupId}/players/{playerId}/ratings",
            new { lineRating = 5m, canPlayGoalkeeper = true, goalkeeperRating = 8m, primaryRole = "Goalkeeper" }));
        Assert.Equal("Goalkeeper", accepted.GetProperty("primaryRole").GetString());

        var listedAfter = await ReadAsync(await admin.GetAsync($"/api/groups/{groupId}/players"));
        var afterItem = listedAfter.EnumerateArray().Single(p => p.GetProperty("playerProfileId").GetGuid() == playerId);
        Assert.Equal("Goalkeeper", afterItem.GetProperty("primaryRole").GetString());

        var me = await ReadAsync(await player.GetAsync("/api/auth/me"));
        Assert.Equal("Goalkeeper", me.GetProperty("primaryRole").GetString());

        var match = await CreateMatchAsync(admin, groupId, "Elenco", Casual.AddHours(6), playerLimit: 2, goalkeeperLimit: 2);
        var detail = await ReadAsync(await JoinAsync(player, match.GetProperty("id").GetGuid(), "Goalkeeper"));
        var rosterItem = detail.GetProperty("goalkeeperConfirmed")[0];
        Assert.Equal("Goalkeeper", rosterItem.GetProperty("primaryRole").GetString());
        Assert.True(rosterItem.GetProperty("canPlayGoalkeeper").GetBoolean());
        Assert.Equal(JsonValueKind.Null, rosterItem.GetProperty("goalkeeperRating").ValueKind);
        Assert.True(detail.GetProperty("canPlayGoalkeeper").GetBoolean());
        Assert.Equal("Goalkeeper", detail.GetProperty("primaryRole").GetString());
    }

    [Fact]
    public async Task Member_does_not_receive_goalkeeper_rating_in_match_detail_but_admin_does()
    {
        var (admin, groupId, _) = await AdminAsync();
        var match = await CreateMatchAsync(admin, groupId, "Sigilo notas", Casual.AddHours(6), playerLimit: 4, goalkeeperLimit: 2);
        var matchId = match.GetProperty("id").GetGuid();
        var (gk, gkId) = await RegisterAsync("11988881101", "Goleiro Sigilo");
        var (member, memberId) = await RegisterAsync("11988881102", "Linha Sigilo");
        await RateAsync(admin, groupId, gkId, true, 8.5m, primaryRole: "Goalkeeper");
        await RateAsync(admin, groupId, memberId, false, null);
        await ReadAsync(await JoinAsync(gk, matchId, "Goalkeeper"));
        await ReadAsync(await JoinAsync(member, matchId));

        var memberDetail = await ReadAsync(await member.GetAsync($"/api/matches/{matchId}"));
        var memberKeeper = memberDetail.GetProperty("goalkeeperConfirmed").EnumerateArray()
            .Single(r => r.GetProperty("playerProfileId").GetGuid() == gkId);
        Assert.Equal(JsonValueKind.Null, memberKeeper.GetProperty("goalkeeperRating").ValueKind);
        Assert.All(memberDetail.GetProperty("confirmed").EnumerateArray(), r =>
            Assert.Equal(JsonValueKind.Null, r.GetProperty("goalkeeperRating").ValueKind));

        var adminDetail = await ReadAsync(await admin.GetAsync($"/api/matches/{matchId}"));
        var adminKeeper = adminDetail.GetProperty("goalkeeperConfirmed").EnumerateArray()
            .Single(r => r.GetProperty("playerProfileId").GetGuid() == gkId);
        Assert.Equal(8.5m, adminKeeper.GetProperty("goalkeeperRating").GetDecimal());
    }

    [Fact]
    public async Task Revoking_goalkeeper_aptitude_removes_active_goalkeeper_registrations_and_promotes_next()
    {
        var (admin, groupId, _) = await AdminAsync();
        var matchA = await CreateMatchAsync(admin, groupId, "Gol A", Casual.AddHours(6), playerLimit: 4, goalkeeperLimit: 1);
        var matchB = await CreateMatchAsync(admin, groupId, "Gol B", Casual.AddHours(8), playerLimit: 4, goalkeeperLimit: 1);
        var idA = matchA.GetProperty("id").GetGuid();
        var idB = matchB.GetProperty("id").GetGuid();

        var (g1, g1Id) = await RegisterAsync("11988881111", "Goleiro 1");
        var (g2, g2Id) = await RegisterAsync("11988881112", "Goleiro 2");
        var (g3, g3Id) = await RegisterAsync("11988881113", "Goleiro 3");
        var (h1, h1Id) = await RegisterAsync("11988881114", "Goleiro B");
        foreach (var id in new[] { g1Id, g2Id, g3Id, h1Id })
            await RateAsync(admin, groupId, id, true, 7m);

        await ReadAsync(await JoinAsync(g1, idA, "Goalkeeper"));
        await ReadAsync(await JoinAsync(g2, idA, "Goalkeeper"));
        await ReadAsync(await JoinAsync(g3, idA, "Goalkeeper"));
        await ReadAsync(await JoinAsync(h1, idB, "Goalkeeper"));
        await ReadAsync(await JoinAsync(g1, idB, "Goalkeeper"));

        var beforeA = await ReadAsync(await admin.GetAsync($"/api/matches/{idA}"));
        Assert.Equal([g1Id], Ids(beforeA, "goalkeeperConfirmed"));
        Assert.Equal([g2Id, g3Id], Ids(beforeA, "goalkeeperWaitlist"));
        var beforeB = await ReadAsync(await admin.GetAsync($"/api/matches/{idB}"));
        Assert.Equal([h1Id], Ids(beforeB, "goalkeeperConfirmed"));
        Assert.Equal([g1Id], Ids(beforeB, "goalkeeperWaitlist"));

        await RateAsync(admin, groupId, g1Id, false, null);

        var afterA = await ReadAsync(await admin.GetAsync($"/api/matches/{idA}"));
        Assert.Equal([g2Id], Ids(afterA, "goalkeeperConfirmed"));
        Assert.Equal([g3Id], Ids(afterA, "goalkeeperWaitlist"));
        Assert.DoesNotContain(g1Id, Ids(afterA, "goalkeeperConfirmed"));
        Assert.DoesNotContain(g1Id, Ids(afterA, "goalkeeperWaitlist"));

        var afterB = await ReadAsync(await admin.GetAsync($"/api/matches/{idB}"));
        Assert.Equal([h1Id], Ids(afterB, "goalkeeperConfirmed"));
        Assert.Empty(Ids(afterB, "goalkeeperWaitlist"));

        // Quem saiu do gol na B, depois da revogação, não promove o jogador inapto.
        await ReadAsync(await h1.PostAsync($"/api/matches/{idB}/leave", null));
        var afterLeaveB = await ReadAsync(await admin.GetAsync($"/api/matches/{idB}"));
        Assert.Empty(Ids(afterLeaveB, "goalkeeperConfirmed"));
        Assert.Empty(Ids(afterLeaveB, "goalkeeperWaitlist"));
    }

    [Fact]
    public async Task Revoking_goalkeeper_aptitude_bumps_version_of_open_future_match_without_goalkeeper_registration()
    {
        var (admin, groupId, _) = await AdminAsync();
        var match = await CreateMatchAsync(admin, groupId, "Gol sem inscricao", Casual.AddHours(6), playerLimit: 4, goalkeeperLimit: 1);
        var matchId = match.GetProperty("id").GetGuid();
        var (gk, gkId) = await RegisterAsync("11988881201", "Goleiro Removido");
        await RateAsync(admin, groupId, gkId, true, 7m);
        var before = await ReadAsync(await admin.GetAsync($"/api/matches/{matchId}"));
        Assert.Empty(Ids(before, "goalkeeperConfirmed"));

        await RateAsync(admin, groupId, gkId, false, null);

        var after = await ReadAsync(await admin.GetAsync($"/api/matches/{matchId}"));
        Assert.Equal(Version(before) + 1, Version(after));
    }

    [Fact]
    public async Task Revoking_goalkeeper_aptitude_with_auto_promote_off_leaves_goalkeeper_spot_open()
    {
        var (admin, groupId, _) = await AdminAsync();
        await ReadAsync(await admin.PutAsJsonAsync($"/api/groups/{groupId}/registration-schedule", new
        {
            enabled = false, matchDay = 4, matchTime = "20:00", location = "Arena Pombal", title = "Pelada de quinta", playerLimit = 14,
            monthlyOpenDay = 2, monthlyOpenTime = "12:00", casualOpenDay = 3, casualOpenTime = "12:00", autoPromoteWaitlist = false,
            cancellationFineEnabled = false, cancellationFineDeadline = "17:00", cancellationFineAmount = 15m
        }));
        var match = await CreateMatchAsync(admin, groupId, "Gol sem auto", Casual.AddHours(6), playerLimit: 4, goalkeeperLimit: 1);
        var matchId = match.GetProperty("id").GetGuid();
        var (g1, g1Id) = await RegisterAsync("11988881211", "Goleiro 1");
        var (g2, g2Id) = await RegisterAsync("11988881212", "Goleiro 2");
        var (g3, g3Id) = await RegisterAsync("11988881213", "Goleiro 3");
        foreach (var id in new[] { g1Id, g2Id, g3Id }) await RateAsync(admin, groupId, id, true, 7m);
        await ReadAsync(await JoinAsync(g1, matchId, "Goalkeeper"));
        await ReadAsync(await JoinAsync(g2, matchId, "Goalkeeper"));
        await ReadAsync(await JoinAsync(g3, matchId, "Goalkeeper"));

        await RateAsync(admin, groupId, g1Id, false, null);

        var after = await ReadAsync(await admin.GetAsync($"/api/matches/{matchId}"));
        Assert.Empty(Ids(after, "goalkeeperConfirmed"));
        Assert.Equal([g2Id, g3Id], Ids(after, "goalkeeperWaitlist"));
        Assert.Equal(1, after.GetProperty("match").GetProperty("goalkeeperSpotsRemaining").GetInt32());
        Assert.Equal(1, after.GetProperty("goalkeeperWaitlist")[0].GetProperty("waitlistPosition").GetInt32());
        Assert.Equal(2, after.GetProperty("goalkeeperWaitlist")[1].GetProperty("waitlistPosition").GetInt32());
    }

    [Fact]
    public async Task Revoking_goalkeeper_aptitude_with_auto_promote_promotes_and_notifies_next_goalkeeper()
    {
        var (admin, groupId, _) = await AdminAsync();
        var match = await CreateMatchAsync(admin, groupId, "Gol auto", Casual.AddHours(6), playerLimit: 4, goalkeeperLimit: 1);
        var matchId = match.GetProperty("id").GetGuid();
        var (g1, g1Id) = await RegisterAsync("11988881221", "Goleiro 1");
        var (g2, g2Id) = await RegisterAsync("11988881222", "Goleiro 2");
        var (g3, g3Id) = await RegisterAsync("11988881223", "Goleiro 3");
        foreach (var id in new[] { g1Id, g2Id, g3Id }) await RateAsync(admin, groupId, id, true, 7m);
        await ReadAsync(await JoinAsync(g1, matchId, "Goalkeeper"));
        await ReadAsync(await JoinAsync(g2, matchId, "Goalkeeper"));
        await ReadAsync(await JoinAsync(g3, matchId, "Goalkeeper"));

        await RateAsync(admin, groupId, g1Id, false, null);

        var after = await ReadAsync(await admin.GetAsync($"/api/matches/{matchId}"));
        Assert.Equal([g2Id], Ids(after, "goalkeeperConfirmed"));
        Assert.Equal([g3Id], Ids(after, "goalkeeperWaitlist"));

        var notifications = await ReadAsync(await g2.GetAsync($"/api/notifications/me?groupId={groupId}"));
        Assert.Contains(notifications.GetProperty("items").EnumerateArray(),
            n => n.GetProperty("category").GetString() == "WaitlistPromoted" && n.GetProperty("matchId").GetGuid() == matchId);
        var g3Notifications = await ReadAsync(await g3.GetAsync($"/api/notifications/me?groupId={groupId}"));
        Assert.DoesNotContain(g3Notifications.GetProperty("items").EnumerateArray(),
            n => n.GetProperty("category").GetString() == "WaitlistPromoted" && n.GetProperty("matchId").GetGuid() == matchId);
    }

    [Fact]
    public async Task Admin_remove_persists_removed_status_without_withdrawn_at()
    {
        var (admin, groupId, _) = await AdminAsync();
        var match = await CreateMatchAsync(admin, groupId, "Remocao", Casual.AddHours(6), playerLimit: 2, goalkeeperLimit: 1);
        var matchId = match.GetProperty("id").GetGuid();
        var (player, playerId) = await RegisterAsync("11988881121", "Removido");
        await ReadAsync(await JoinAsync(player, matchId));

        var removed = await ReadAsync(await admin.PostAsync($"/api/matches/{matchId}/registrations/{playerId}/remove", null));
        Assert.Empty(Ids(removed, "confirmed"));
        Assert.Empty(Ids(removed, "waitlist"));

        using var scope = _host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var registration = await db.MatchRegistrations.SingleAsync(r => r.MatchId == matchId && r.PlayerProfileId == playerId);
        Assert.Equal(RegistrationStatus.Removed, registration.Status);
        Assert.Null(registration.WithdrawnAt);
        Assert.Null(registration.WaitlistPosition);
    }

    [Fact]
    public async Task Draw_uses_only_goalkeeper_slot_and_never_falls_back_to_apt_line_players()
    {
        var (admin, groupId, _) = await AdminAsync();
        var match = await CreateMatchAsync(admin, groupId, "Sorteio", Casual.AddHours(6), playerLimit: 10, goalkeeperLimit: 4);
        var matchId = match.GetProperty("id").GetGuid();

        var lineApt = new List<Guid>();
        for (var i = 1; i <= 5; i++)
        {
            var (client, id) = await RegisterAsync($"1198888106{i}", $"Linha {i}");
            await ReadAsync(await JoinAsync(client, matchId, "Line"));
            if (i <= 2)
            {
                await RateAsync(admin, groupId, id, true, 9m);
                lineApt.Add(id);
            }
        }
        for (var i = 1; i <= 2; i++)
        {
            var (client, id) = await RegisterAsync($"1198888107{i}", $"Goleiro {i}");
            await RateAsync(admin, groupId, id, true, 7m + i);
            await ReadAsync(await JoinAsync(client, matchId, "Goalkeeper"));
        }

        var draw = await ReadAsync(await admin.PostAsJsonAsync($"/api/matches/{matchId}/draw", new { seed = "sem-fallback" }));
        Assert.Equal(2, draw.GetProperty("goalkeepersAssigned").GetInt32());
        var rolesByPlayer = draw.GetProperty("teams").EnumerateArray()
            .SelectMany(t => t.GetProperty("members").EnumerateArray())
            .ToDictionary(m => m.GetProperty("playerProfileId").GetGuid(), m => m.GetProperty("role").GetString());
        Assert.All(lineApt, id => Assert.Equal("Line", rolesByPlayer[id]));
        Assert.Equal(2, rolesByPlayer.Count(kv => kv.Value == "Goalkeeper"));
        Assert.Contains(draw.GetProperty("warnings").EnumerateArray(), w => w.GetString()!.Contains("sem goleiro"));
    }

    private sealed class TestClock(DateTimeOffset now) : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = now;
        public override DateTimeOffset GetUtcNow() => Now;
    }
}
