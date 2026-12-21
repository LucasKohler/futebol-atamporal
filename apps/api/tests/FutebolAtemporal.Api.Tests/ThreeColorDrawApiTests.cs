using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using FutebolAtemporal.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace FutebolAtemporal.Api.Tests;

/// <summary>Tarefas 10/11: sorteio de três cores, privacidade, troca, revalidação e preservação do elenco.</summary>
public class ThreeColorDrawApiTests : IClassFixture<WebApplicationFactory<Program>>
{
    private const string AdminPhone = "11999999999";
    private readonly WebApplicationFactory<Program> _factory;

    public ThreeColorDrawApiTests(WebApplicationFactory<Program> factory)
    {
        _factory = factory.WithWebHostBuilder(builder =>
        {
            builder.UseSetting("Database:UseSqlite", "true");
            builder.UseSetting("ConnectionStrings:Default", $"Data Source=draw3-{Guid.NewGuid():N}.db");
            builder.UseSetting("Seed:AdminPhone", AdminPhone);
        });
    }

    private sealed record Scenario(HttpClient Admin, Guid GroupId, Guid MatchId, Guid AdminProfileId, Dictionary<string, (HttpClient Client, Guid ProfileId)> Players);

    private HttpClient NewClient() => _factory.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });

    /// <summary>Admin + 8 jogadores fictícios confirmados; G1..G3 aptos ao gol com notas 9, 8 e 7.</summary>
    private async Task<Scenario> ScenarioAsync(string prefix)
    {
        var admin = NewClient();
        var login = await TestAuth.LoginAsync(admin, AdminPhone);
        var me = await Json(login);
        var groupId = me.GetProperty("memberships")[0].GetProperty("groupId").GetGuid();
        var adminProfileId = me.GetProperty("playerProfileId").GetGuid();
        var create = await admin.PostAsJsonAsync("/api/matches", new
        {
            groupId, title = "Três cores", startsAt = DateTimeOffset.UtcNow.AddDays(2), location = "Arena", playerLimit = 20, openRegistrations = true
        });
        var matchId = (await create.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.OK, (await admin.PostAsync($"/api/matches/{matchId}/join", null)).StatusCode);

        var players = new Dictionary<string, (HttpClient, Guid)>();
        var names = new[] { "G1", "G2", "G3", "L1", "L2", "L3", "L4", "L5" };
        decimal[] gk = [9m, 8m, 7m];
        for (var i = 0; i < names.Length; i++)
        {
            var c = NewClient();
            var reg = await c.PostAsJsonAsync("/api/auth/register", new { phone = $"1198{prefix}{i:D5}", displayName = names[i], password = TestAuth.Password });
            Assert.Equal(HttpStatusCode.OK, reg.StatusCode);
            var id = (await reg.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("playerProfileId").GetGuid();
            if (names[i].StartsWith('G'))
            {
                var gkIndex = int.Parse(names[i][1..]) - 1;
                var r = await admin.PutAsJsonAsync($"/api/groups/{groupId}/players/{id}/ratings",
                    new { lineRating = 4m, canPlayGoalkeeper = true, goalkeeperRating = gk[gkIndex] });
                Assert.Equal(HttpStatusCode.OK, r.StatusCode);
                Assert.Equal(HttpStatusCode.OK, (await c.PostAsJsonAsync($"/api/matches/{matchId}/join", new { slot = "Goalkeeper" })).StatusCode);
            }
            else
            {
                Assert.Equal(HttpStatusCode.OK, (await c.PostAsync($"/api/matches/{matchId}/join", null)).StatusCode);
            }
            players[names[i]] = (c, id);
        }
        return new Scenario(admin, groupId, matchId, adminProfileId, players);
    }

    private static async Task<JsonElement> Json(HttpResponseMessage res) => await res.Content.ReadFromJsonAsync<JsonElement>();

    private static async Task<JsonElement> DrawAsync(Scenario s, string seed)
    {
        var res = await s.Admin.PostAsJsonAsync($"/api/matches/{s.MatchId}/draw", new { seed });
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        return await Json(res);
    }

    private static async Task SetAdminLineRatingAsync(Scenario s, decimal rating)
    {
        var res = await s.Admin.PutAsJsonAsync($"/api/groups/{s.GroupId}/players/{s.AdminProfileId}/ratings",
            new { lineRating = rating, canPlayGoalkeeper = false, goalkeeperRating = (decimal?)null });
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
    }

    private static List<(string? Color, List<(Guid Id, string Role)> Members)> DefaultManualTeams(Scenario s, string?[]? colors = null)
        => [
            ((colors?[0]), [
                (s.Players["G1"].ProfileId, "Goalkeeper"),
                (s.Players["L1"].ProfileId, "Line"),
                (s.Players["L2"].ProfileId, "Line")
            ]),
            ((colors?[1]), [
                (s.Players["G2"].ProfileId, "Goalkeeper"),
                (s.Players["L3"].ProfileId, "Line"),
                (s.Players["L4"].ProfileId, "Line")
            ]),
            ((colors?[2]), [
                (s.Players["G3"].ProfileId, "Goalkeeper"),
                (s.Players["L5"].ProfileId, "Line"),
                (s.AdminProfileId, "Line")
            ])
        ];

    private static object ManualBody(IEnumerable<(string? Color, List<(Guid Id, string Role)> Members)> teams)
        => new
        {
            teams = teams.Select(t => new
            {
                color = t.Color,
                members = t.Members.Select(m => new { playerProfileId = m.Id, role = m.Role }).ToArray()
            }).ToArray()
        };

    private static async Task<JsonElement> ManualDrawAsync(Scenario s, object? body = null)
    {
        var res = await s.Admin.PostAsJsonAsync($"/api/matches/{s.MatchId}/draw/manual", body ?? ManualBody(DefaultManualTeams(s)));
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        return await Json(res);
    }

    private static object RosterBody(IEnumerable<(Guid TeamId, List<(Guid Id, string Role)> Members)> teams)
        => new
        {
            teams = teams.Select(t => new
            {
                teamId = t.TeamId,
                members = t.Members.Select(m => new { playerProfileId = m.Id, role = m.Role }).ToArray()
            }).ToArray()
        };

    private static object ColorsBody(IEnumerable<(Guid TeamId, string? Color)> teams)
        => new { teams = teams.Select(t => new { teamId = t.TeamId, color = t.Color }).ToArray() };

    private static List<JsonElement> Teams(JsonElement draw) => draw.GetProperty("teams").EnumerateArray().ToList();

    private static List<(Guid Id, string Role)> MembersOf(JsonElement team)
        => team.GetProperty("members").EnumerateArray()
            .Select(m => (m.GetProperty("playerProfileId").GetGuid(), m.GetProperty("role").GetString()!))
            .ToList();

    /// <summary>Fecha a rodada pela súmula de três cores com um confronto 0 x 0 entre as duas primeiras cores.</summary>
    private static Task<HttpResponseMessage> CloseScorelessAsync(Scenario s, JsonElement draw, object[] presence)
        => s.Admin.PostAsJsonAsync($"/api/matches/{s.MatchId}/result/round", new
        {
            presence,
            games = new[]
            {
                new
                {
                    homeTeamId = draw.GetProperty("teams")[0].GetProperty("id").GetGuid(),
                    awayTeamId = draw.GetProperty("teams")[1].GetProperty("id").GetGuid(),
                    homeScore = 0,
                    awayScore = 0,
                    penaltyWinnerTeamId = draw.GetProperty("teams")[0].GetProperty("id").GetGuid()
                }
            },
            goals = Array.Empty<object>()
        });

    private static string Composition(JsonElement draw)
        => string.Join(" / ", draw.GetProperty("teams").EnumerateArray().Select(t =>
            t.GetProperty("name").GetString() + ":" + string.Join(",", t.GetProperty("members").EnumerateArray()
                .Select(m => m.GetProperty("displayName").GetString() + (m.GetProperty("role").GetString() == "Goalkeeper" ? "(G)" : "")))));

    [Fact]
    public async Task Admin_draws_three_colors_with_one_keeper_each_and_seed_reproduces()
    {
        var s = await ScenarioAsync("71");
        var draw = await DrawAsync(s, "rodada-1");

        var teams = draw.GetProperty("teams").EnumerateArray().ToList();
        Assert.Equal(["Time 1", "Time 2", "Time 3"], teams.Select(t => t.GetProperty("name").GetString()));
        Assert.All(teams, t => Assert.Equal(JsonValueKind.Null, t.GetProperty("color").ValueKind));
        Assert.All(teams, t => Assert.Single(t.GetProperty("members").EnumerateArray(), m => m.GetProperty("role").GetString() == "Goalkeeper"));
        Assert.All(teams, t => Assert.Equal(3, t.GetProperty("members").GetArrayLength()));
        Assert.Equal("3cores-v1", draw.GetProperty("algorithmVersion").GetString());
        Assert.Equal(3, draw.GetProperty("goalkeepersAssigned").GetInt32());
        Assert.Equal(2m, draw.GetProperty("goalkeeperSpread").GetDecimal());
        Assert.Equal(JsonValueKind.Number, draw.GetProperty("lineAverageSpread").ValueKind);
        Assert.True(draw.GetProperty("canConfirm").GetBoolean());

        var again = await DrawAsync(s, "rodada-1");
        Assert.Equal(Composition(draw), Composition(again));

        var match = await Json(await s.Admin.GetAsync($"/api/matches/{s.MatchId}"));
        Assert.Equal("RegistrationClosed", match.GetProperty("match").GetProperty("status").GetString());
    }

    [Fact]
    public async Task Players_see_only_confirmed_draw_without_ratings_and_history_hides_rating()
    {
        var s = await ScenarioAsync("72");
        var player = s.Players["L1"].Client;
        var draw = await DrawAsync(s, "privacidade");

        Assert.Equal(HttpStatusCode.NotFound, (await player.GetAsync($"/api/matches/{s.MatchId}/draw")).StatusCode);

        var drawId = draw.GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.OK, (await s.Admin.PostAsync($"/api/matches/{s.MatchId}/draw/{drawId}/confirm", null)).StatusCode);

        var seen = await Json(await player.GetAsync($"/api/matches/{s.MatchId}/draw"));
        Assert.Equal("Confirmed", seen.GetProperty("status").GetString());
        Assert.Equal(JsonValueKind.Null, seen.GetProperty("lineAverageSpread").ValueKind);
        Assert.Equal(JsonValueKind.Null, seen.GetProperty("goalkeeperSpread").ValueKind);
        Assert.Equal(JsonValueKind.Null, seen.GetProperty("strengthDelta").ValueKind);
        Assert.Empty(seen.GetProperty("warnings").EnumerateArray());
        Assert.All(seen.GetProperty("teams").EnumerateArray(), t =>
        {
            Assert.Equal(JsonValueKind.Null, t.GetProperty("lineSum").ValueKind);
            Assert.Equal(JsonValueKind.Null, t.GetProperty("totalSkill").ValueKind);
            Assert.Equal(JsonValueKind.Null, t.GetProperty("goalkeeperRating").ValueKind);
            Assert.All(t.GetProperty("members").EnumerateArray(), m =>
            {
                Assert.Equal(JsonValueKind.Null, m.GetProperty("skillRating").ValueKind);
                Assert.Equal(JsonValueKind.Null, m.GetProperty("goalkeeperRating").ValueKind);
            });
        });

        var playerHistory = await Json(await player.GetAsync($"/api/players/{s.Players["L1"].ProfileId}/history"));
        Assert.Equal(JsonValueKind.Null, playerHistory.GetProperty("skillRating").ValueKind);
        var adminHistory = await Json(await s.Admin.GetAsync($"/api/players/{s.Players["L1"].ProfileId}/history"));
        Assert.Equal(JsonValueKind.Number, adminHistory.GetProperty("skillRating").ValueKind);
    }

    [Fact]
    public async Task Swap_updates_metrics_invalidates_confirmation_and_checks_goalkeeper_aptitude()
    {
        var s = await ScenarioAsync("73");
        var draw = await DrawAsync(s, "troca");
        var drawId = draw.GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.OK, (await s.Admin.PostAsync($"/api/matches/{s.MatchId}/draw/{drawId}/confirm", null)).StatusCode);
        // Confirmação repetida é idempotente.
        Assert.Equal(HttpStatusCode.OK, (await s.Admin.PostAsync($"/api/matches/{s.MatchId}/draw/{drawId}/confirm", null)).StatusCode);

        var teams = draw.GetProperty("teams").EnumerateArray().ToList();
        Guid LineOf(int team) => teams[team].GetProperty("members").EnumerateArray()
            .First(m => m.GetProperty("role").GetString() == "Line").GetProperty("playerProfileId").GetGuid();
        Guid KeeperOf(int team) => teams[team].GetProperty("members").EnumerateArray()
            .First(m => m.GetProperty("role").GetString() == "Goalkeeper").GetProperty("playerProfileId").GetGuid();

        var (a, b) = (LineOf(0), LineOf(1));
        var swap = await s.Admin.PostAsJsonAsync($"/api/matches/{s.MatchId}/draw/{drawId}/swap", new { playerA = a, playerB = b });
        Assert.Equal(HttpStatusCode.OK, swap.StatusCode);
        var swapped = await Json(swap);
        Assert.Equal("Draft", swapped.GetProperty("status").GetString());
        Assert.Contains(swapped.GetProperty("teams")[0].GetProperty("members").EnumerateArray(), m => m.GetProperty("playerProfileId").GetGuid() == b);
        var match = await Json(await s.Admin.GetAsync($"/api/matches/{s.MatchId}"));
        Assert.Equal("RegistrationClosed", match.GetProperty("match").GetProperty("status").GetString());

        // Jogador de linha não apto não pode assumir o gol (os três aptos G1..G3 estão todos no gol).
        var badSwap = await s.Admin.PostAsJsonAsync($"/api/matches/{s.MatchId}/draw/{drawId}/swap", new { playerA = KeeperOf(0), playerB = LineOf(2) });
        Assert.Equal(HttpStatusCode.BadRequest, badSwap.StatusCode);
        Assert.Contains("apto para o gol", (await Json(badSwap)).GetProperty("detail").GetString());

        // Escopo de rota: sorteio de outra partida não é aceito.
        var wrong = await s.Admin.PostAsync($"/api/matches/{Guid.NewGuid()}/draw/{drawId}/confirm", null);
        Assert.Equal(HttpStatusCode.BadRequest, wrong.StatusCode);

        // Jogador comum não troca.
        var asPlayer = await s.Players["L2"].Client.PostAsJsonAsync($"/api/matches/{s.MatchId}/draw/{drawId}/swap", new { playerA = a, playerB = b });
        Assert.Equal(HttpStatusCode.Forbidden, asPlayer.StatusCode);
    }

    [Fact]
    public async Task Roster_change_after_confirmed_draw_requires_new_review()
    {
        var s = await ScenarioAsync("74");
        var draw = await DrawAsync(s, "revalidar");
        var drawId = draw.GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.OK, (await s.Admin.PostAsync($"/api/matches/{s.MatchId}/draw/{drawId}/confirm", null)).StatusCode);

        Assert.Equal(HttpStatusCode.OK, (await s.Players["L5"].Client.PostAsync($"/api/matches/{s.MatchId}/leave", null)).StatusCode);

        var match = await Json(await s.Admin.GetAsync($"/api/matches/{s.MatchId}"));
        Assert.Equal("RegistrationClosed", match.GetProperty("match").GetProperty("status").GetString());
        var current = await Json(await s.Admin.GetAsync($"/api/matches/{s.MatchId}/draw"));
        Assert.Equal("Draft", current.GetProperty("status").GetString());
        Assert.True(current.GetProperty("rosterChanged").GetBoolean());
        Assert.False(current.GetProperty("canConfirm").GetBoolean());
        Assert.Contains("L5", current.GetProperty("rosterChanges")[0].GetString());

        var confirm = await s.Admin.PostAsync($"/api/matches/{s.MatchId}/draw/{drawId}/confirm", null);
        Assert.Equal(HttpStatusCode.BadRequest, confirm.StatusCode);

        // Jogador deixa de ver a escalação que não vale mais.
        Assert.Equal(HttpStatusCode.NotFound, (await s.Players["L1"].Client.GetAsync($"/api/matches/{s.MatchId}/draw")).StatusCode);

        var redraw = await DrawAsync(s, "revalidar-2");
        Assert.False(redraw.GetProperty("rosterChanged").GetBoolean());
        Assert.True(redraw.GetProperty("canConfirm").GetBoolean());
        Assert.Equal(8, redraw.GetProperty("teams").EnumerateArray().Sum(t => t.GetProperty("members").GetArrayLength()));
    }

    [Fact]
    public async Task Confirmed_slot_change_after_draw_marks_roster_changed_and_blocks_confirmation()
    {
        var s = await ScenarioAsync("13");
        var draw = await DrawAsync(s, "slot-change");
        var drawId = draw.GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.OK, (await s.Admin.PostAsync($"/api/matches/{s.MatchId}/draw/{drawId}/confirm", null)).StatusCode);

        // Reabre a lista e troca um goleiro confirmado para a linha (a linha tem vaga: ele segue confirmado).
        Assert.Equal(HttpStatusCode.OK, (await s.Admin.PostAsJsonAsync($"/api/matches/{s.MatchId}/transition", new { status = "RegistrationClosed" })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await s.Admin.PostAsJsonAsync($"/api/matches/{s.MatchId}/transition", new { status = "RegistrationOpen" })).StatusCode);
        var switched = await Json(await s.Players["G1"].Client.PostAsJsonAsync($"/api/matches/{s.MatchId}/join", new { slot = "Line", switchSlot = true }));
        Assert.Equal("Confirmed", switched.GetProperty("myStatus").GetString());
        Assert.Equal("Line", switched.GetProperty("mySlot").GetString());
        Assert.Contains(switched.GetProperty("confirmed").EnumerateArray(), r => r.GetProperty("playerProfileId").GetGuid() == s.Players["G1"].ProfileId);

        var current = await Json(await s.Admin.GetAsync($"/api/matches/{s.MatchId}/draw"));
        Assert.Equal("Draft", current.GetProperty("status").GetString());
        Assert.True(current.GetProperty("rosterChanged").GetBoolean());
        Assert.False(current.GetProperty("canConfirm").GetBoolean());

        var confirm = await s.Admin.PostAsync($"/api/matches/{s.MatchId}/draw/{drawId}/confirm", null);
        Assert.Equal(HttpStatusCode.BadRequest, confirm.StatusCode);
    }

    [Fact]
    public async Task Roster_update_after_slot_change_clears_roster_changed_and_allows_confirmation()
    {
        var s = await ScenarioAsync("14");
        var draw = await DrawAsync(s, "slot-fix");
        var drawId = draw.GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.OK, (await s.Admin.PostAsync($"/api/matches/{s.MatchId}/draw/{drawId}/confirm", null)).StatusCode);

        Assert.Equal(HttpStatusCode.OK, (await s.Admin.PostAsJsonAsync($"/api/matches/{s.MatchId}/transition", new { status = "RegistrationClosed" })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await s.Admin.PostAsJsonAsync($"/api/matches/{s.MatchId}/transition", new { status = "RegistrationOpen" })).StatusCode);
        var switched = await Json(await s.Players["G1"].Client.PostAsJsonAsync($"/api/matches/{s.MatchId}/join", new { slot = "Line", switchSlot = true }));
        Assert.Equal("Confirmed", switched.GetProperty("myStatus").GetString());
        Assert.Equal("Line", switched.GetProperty("mySlot").GetString());

        var current = await Json(await s.Admin.GetAsync($"/api/matches/{s.MatchId}/draw"));
        Assert.True(current.GetProperty("rosterChanged").GetBoolean());

        var teams = Teams(current);
        var roster = RosterBody(teams.Select(t => (
            t.GetProperty("id").GetGuid(),
            MembersOf(t).Select(m => (m.Id, m.Id == s.Players["G1"].ProfileId ? "Line" : m.Role)).ToList())));
        var fixedRes = await s.Admin.PutAsJsonAsync($"/api/matches/{s.MatchId}/draws/{drawId}/roster", roster);
        Assert.Equal(HttpStatusCode.OK, fixedRes.StatusCode);
        var fixedDraw = await Json(fixedRes);
        Assert.False(fixedDraw.GetProperty("rosterChanged").GetBoolean());
        Assert.True(fixedDraw.GetProperty("canConfirm").GetBoolean());

        var confirmed = await s.Admin.PostAsync($"/api/matches/{s.MatchId}/draw/{drawId}/confirm", null);
        Assert.Equal(HttpStatusCode.OK, confirmed.StatusCode);
        Assert.Equal("Confirmed", (await Json(confirmed)).GetProperty("status").GetString());
    }

    [Fact]
    public async Task Pre_deploy_draw_without_roster_snapshot_detects_line_to_goalkeeper_slot_change()
    {
        var s = await ScenarioAsync("15");
        var rating = await s.Admin.PutAsJsonAsync($"/api/groups/{s.GroupId}/players/{s.Players["L1"].ProfileId}/ratings",
            new { lineRating = 4m, canPlayGoalkeeper = true, goalkeeperRating = 6m });
        Assert.Equal(HttpStatusCode.OK, rating.StatusCode);
        var draw = await DrawAsync(s, "legado-sem-roster");
        var drawId = draw.GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.OK, (await s.Admin.PostAsync($"/api/matches/{s.MatchId}/draw/{drawId}/confirm", null)).StatusCode);

        await using (var scope = _factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var entries = await db.AuditEntries
                .Where(a => a.EntityId == drawId && (a.Action == "draw.created" || a.Action == "draw.manual"))
                .ToListAsync();
            Assert.NotEmpty(entries);
            foreach (var entry in entries)
            {
                var node = System.Text.Json.Nodes.JsonNode.Parse(entry.PayloadJson)!.AsObject();
                node.Remove("roster");
                entry.PayloadJson = node.ToJsonString();
            }
            await db.SaveChangesAsync();
        }

        var before = await Json(await s.Admin.GetAsync($"/api/matches/{s.MatchId}/draw"));
        Assert.False(before.GetProperty("rosterChanged").GetBoolean());

        Assert.Equal(HttpStatusCode.OK, (await s.Admin.PostAsJsonAsync($"/api/matches/{s.MatchId}/transition", new { status = "RegistrationClosed" })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await s.Admin.PostAsJsonAsync($"/api/matches/{s.MatchId}/transition", new { status = "RegistrationOpen" })).StatusCode);
        var switched = await Json(await s.Players["L1"].Client.PostAsJsonAsync($"/api/matches/{s.MatchId}/join", new { slot = "Goalkeeper", switchSlot = true }));
        Assert.Equal("Confirmed", switched.GetProperty("myStatus").GetString());
        Assert.Equal("Goalkeeper", switched.GetProperty("mySlot").GetString());

        var current = await Json(await s.Admin.GetAsync($"/api/matches/{s.MatchId}/draw"));
        Assert.True(current.GetProperty("rosterChanged").GetBoolean());
        Assert.False(current.GetProperty("canConfirm").GetBoolean());
        var confirm = await s.Admin.PostAsync($"/api/matches/{s.MatchId}/draw/{drawId}/confirm", null);
        Assert.Equal(HttpStatusCode.BadRequest, confirm.StatusCode);
    }

    [Fact]
    public async Task Started_match_freezes_lineup_leave_remove_and_limit_are_refused()
    {
        // Regressão do QA (corte 2): sorteio confirmado + InProgress + desistência rebaixava o sorteio e travava a rodada.
        var s = await ScenarioAsync("76");
        var draw = await DrawAsync(s, "em-andamento");
        var drawId = draw.GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.OK, (await s.Admin.PostAsync($"/api/matches/{s.MatchId}/draw/{drawId}/confirm", null)).StatusCode);
        var start = await s.Admin.PostAsJsonAsync($"/api/matches/{s.MatchId}/transition", new { status = "InProgress" });
        Assert.Equal(HttpStatusCode.OK, start.StatusCode);

        var leave = await s.Players["L5"].Client.PostAsync($"/api/matches/{s.MatchId}/leave", null);
        Assert.Equal(HttpStatusCode.BadRequest, leave.StatusCode);
        Assert.Contains("já começou", (await Json(leave)).GetProperty("detail").GetString());

        var remove = await s.Admin.PostAsync($"/api/matches/{s.MatchId}/registrations/{s.Players["L4"].ProfileId}/remove", null);
        Assert.Equal(HttpStatusCode.BadRequest, remove.StatusCode);

        var body = new { title = "Três cores", startsAt = DateTimeOffset.UtcNow.AddDays(2), location = "Arena", playerLimit = 25, notes = (string?)null };
        Assert.Equal(HttpStatusCode.BadRequest, (await s.Admin.PutAsJsonAsync($"/api/matches/{s.MatchId}", body)).StatusCode);
        // Editar outros campos com o mesmo limite continua permitido.
        Assert.Equal(HttpStatusCode.OK, (await s.Admin.PutAsJsonAsync($"/api/matches/{s.MatchId}", body with { playerLimit = 20, notes = "Chuva" })).StatusCode);

        // Elenco e status preservados; jogador continua vendo a escalação confirmada.
        var match = await Json(await s.Admin.GetAsync($"/api/matches/{s.MatchId}"));
        Assert.Equal("InProgress", match.GetProperty("match").GetProperty("status").GetString());
        Assert.Equal(6, match.GetProperty("match").GetProperty("confirmedCount").GetInt32());
        Assert.Equal(3, match.GetProperty("match").GetProperty("goalkeeperConfirmedCount").GetInt32());
        var seen = await s.Players["L5"].Client.GetAsync($"/api/matches/{s.MatchId}/draw");
        Assert.Equal(HttpStatusCode.OK, seen.StatusCode);
        var kept = await Json(seen);
        Assert.Equal("Confirmed", kept.GetProperty("status").GetString());
        Assert.Equal(Composition(draw), Composition(kept));
        var adminView = await Json(await s.Admin.GetAsync($"/api/matches/{s.MatchId}/draw"));
        Assert.False(adminView.GetProperty("rosterChanged").GetBoolean());
        Assert.True(adminView.GetProperty("isLocked").GetBoolean());

        // A rodada segue até o fechamento, com a ausência registrada na presença.
        var close = await CloseScorelessAsync(s, draw, [new { playerProfileId = s.Players["L5"].ProfileId, present = false }]);
        Assert.Equal(HttpStatusCode.OK, close.StatusCode);
        var history = await Json(await s.Players["L5"].Client.GetAsync($"/api/players/{s.Players["L5"].ProfileId}/history"));
        Assert.Equal("Absent", history.GetProperty("history")[0].GetProperty("status").GetString());
    }

    [Fact]
    public async Task Completed_match_preserves_lineup_against_new_draw_and_swap()
    {
        var s = await ScenarioAsync("75");
        var draw = await DrawAsync(s, "fechada");
        var drawId = draw.GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.OK, (await s.Admin.PostAsync($"/api/matches/{s.MatchId}/draw/{drawId}/confirm", null)).StatusCode);

        var close = await CloseScorelessAsync(s, draw, []);
        Assert.Equal(HttpStatusCode.OK, close.StatusCode);

        var teams = draw.GetProperty("teams").EnumerateArray().ToList();
        var a = teams[0].GetProperty("members")[1].GetProperty("playerProfileId").GetGuid();
        var b = teams[1].GetProperty("members")[1].GetProperty("playerProfileId").GetGuid();
        var swap = await s.Admin.PostAsJsonAsync($"/api/matches/{s.MatchId}/draw/{drawId}/swap", new { playerA = a, playerB = b });
        Assert.Equal(HttpStatusCode.BadRequest, swap.StatusCode);
        Assert.Contains("preservado", (await Json(swap)).GetProperty("detail").GetString());

        var redraw = await s.Admin.PostAsJsonAsync($"/api/matches/{s.MatchId}/draw", new { seed = "x" });
        Assert.Equal(HttpStatusCode.BadRequest, redraw.StatusCode);

        var kept = await Json(await s.Admin.GetAsync($"/api/matches/{s.MatchId}/draw"));
        Assert.Equal("Confirmed", kept.GetProperty("status").GetString());
        Assert.True(kept.GetProperty("isLocked").GetBoolean());
        Assert.Equal(Composition(draw), Composition(kept));
    }

    [Fact]
    public async Task Colors_update_assigns_clears_and_preserves_confirmation_through_drawn_and_in_progress()
    {
        var s = await ScenarioAsync("81");
        var draw = await DrawAsync(s, "cores");
        var drawId = draw.GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.OK, (await s.Admin.PostAsync($"/api/matches/{s.MatchId}/draw/{drawId}/confirm", null)).StatusCode);
        var ids = Teams(draw).Select(t => t.GetProperty("id").GetGuid()).ToList();

        var assign = await s.Admin.PutAsJsonAsync($"/api/matches/{s.MatchId}/draws/{drawId}/colors",
            ColorsBody([(ids[0], "Vermelho"), (ids[1], "Verde"), (ids[2], "Preto")]));
        Assert.Equal(HttpStatusCode.OK, assign.StatusCode);
        var colored = await Json(assign);
        Assert.Equal("Confirmed", colored.GetProperty("status").GetString());
        Assert.NotEqual(JsonValueKind.Null, colored.GetProperty("confirmedAt").ValueKind);
        Assert.Equal(["Vermelho", "Verde", "Preto"], Teams(colored).Select(t => t.GetProperty("color").GetString()));
        var match = await Json(await s.Admin.GetAsync($"/api/matches/{s.MatchId}"));
        Assert.Equal("Drawn", match.GetProperty("match").GetProperty("status").GetString());

        // Jogador continua vendo a escalação confirmada, agora com as cores atribuídas.
        var seen = await Json(await s.Players["L1"].Client.GetAsync($"/api/matches/{s.MatchId}/draw"));
        Assert.Equal("Confirmed", seen.GetProperty("status").GetString());
        Assert.Equal(["Vermelho", "Verde", "Preto"], Teams(seen).Select(t => t.GetProperty("color").GetString()));

        // Altera uma cor e limpa outra.
        var change = await s.Admin.PutAsJsonAsync($"/api/matches/{s.MatchId}/draws/{drawId}/colors",
            ColorsBody([(ids[0], null), (ids[1], "Laranja"), (ids[2], "Preto")]));
        Assert.Equal(HttpStatusCode.OK, change.StatusCode);
        var changed = await Json(change);
        Assert.Equal([null, "Laranja", "Preto"], Teams(changed).Select(t => t.GetProperty("color").GetString()));
        Assert.Equal("Confirmed", changed.GetProperty("status").GetString());

        // Em andamento ainda permite trocar cores sem desconfirmar.
        Assert.Equal(HttpStatusCode.OK, (await s.Admin.PostAsJsonAsync($"/api/matches/{s.MatchId}/transition", new { status = "InProgress" })).StatusCode);
        var during = await s.Admin.PutAsJsonAsync($"/api/matches/{s.MatchId}/draws/{drawId}/colors",
            ColorsBody([(ids[0], "Vermelho"), (ids[1], "Verde"), (ids[2], null)]));
        Assert.Equal(HttpStatusCode.OK, during.StatusCode);
        var duringDraw = await Json(during);
        Assert.Equal(["Vermelho", "Verde", null], Teams(duringDraw).Select(t => t.GetProperty("color").GetString()));
        Assert.Equal("Confirmed", duringDraw.GetProperty("status").GetString());
        Assert.NotEqual(JsonValueKind.Null, duringDraw.GetProperty("confirmedAt").ValueKind);
        match = await Json(await s.Admin.GetAsync($"/api/matches/{s.MatchId}"));
        Assert.Equal("InProgress", match.GetProperty("match").GetProperty("status").GetString());

        // Jogador comum não altera cores.
        var asPlayer = await s.Players["L1"].Client.PutAsJsonAsync($"/api/matches/{s.MatchId}/draws/{drawId}/colors",
            ColorsBody([(ids[0], "Preto"), (ids[1], null), (ids[2], null)]));
        Assert.Equal(HttpStatusCode.Forbidden, asPlayer.StatusCode);
    }

    [Fact]
    public async Task Colors_update_refuses_invalid_duplicates_unknown_team_and_closed_match()
    {
        var s = await ScenarioAsync("82");
        var draw = await DrawAsync(s, "cores-erro");
        var drawId = draw.GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.OK, (await s.Admin.PostAsync($"/api/matches/{s.MatchId}/draw/{drawId}/confirm", null)).StatusCode);
        var ids = Teams(draw).Select(t => t.GetProperty("id").GetGuid()).ToList();

        var duplicate = await s.Admin.PutAsJsonAsync($"/api/matches/{s.MatchId}/draws/{drawId}/colors",
            ColorsBody([(ids[0], "Vermelho"), (ids[1], "Vermelho"), (ids[2], "Verde")]));
        Assert.Equal(HttpStatusCode.BadRequest, duplicate.StatusCode);

        var invalid = await s.Admin.PutAsJsonAsync($"/api/matches/{s.MatchId}/draws/{drawId}/colors",
            ColorsBody([(ids[0], "Azul"), (ids[1], "Verde"), (ids[2], "Preto")]));
        Assert.Equal(HttpStatusCode.BadRequest, invalid.StatusCode);

        var unknown = await s.Admin.PutAsJsonAsync($"/api/matches/{s.MatchId}/draws/{drawId}/colors",
            ColorsBody([(Guid.NewGuid(), "Vermelho")]));
        Assert.Equal(HttpStatusCode.BadRequest, unknown.StatusCode);

        var kept = await Json(await s.Admin.GetAsync($"/api/matches/{s.MatchId}/draw"));
        Assert.All(Teams(kept), t => Assert.Equal(JsonValueKind.Null, t.GetProperty("color").ValueKind));
        Assert.Equal("Confirmed", kept.GetProperty("status").GetString());

        Assert.Equal(HttpStatusCode.OK, (await CloseScorelessAsync(s, draw, [])).StatusCode);
        var closed = await s.Admin.PutAsJsonAsync($"/api/matches/{s.MatchId}/draws/{drawId}/colors",
            ColorsBody([(ids[0], "Vermelho"), (ids[1], "Verde"), (ids[2], "Preto")]));
        Assert.Equal(HttpStatusCode.BadRequest, closed.StatusCode);
        var after = await Json(await s.Admin.GetAsync($"/api/matches/{s.MatchId}/draw"));
        Assert.All(Teams(after), t => Assert.Equal(JsonValueKind.Null, t.GetProperty("color").ValueKind));
    }

    [Fact]
    public async Task Colors_update_is_refused_on_cancelled_match()
    {
        var s = await ScenarioAsync("83");
        var draw = await DrawAsync(s, "cancelada");
        var drawId = draw.GetProperty("id").GetGuid();
        var ids = Teams(draw).Select(t => t.GetProperty("id").GetGuid()).ToList();
        Assert.Equal(HttpStatusCode.OK, (await s.Admin.PostAsJsonAsync($"/api/matches/{s.MatchId}/transition", new { status = "Cancelled" })).StatusCode);

        var res = await s.Admin.PutAsJsonAsync($"/api/matches/{s.MatchId}/draws/{drawId}/colors",
            ColorsBody([(ids[0], "Vermelho"), (ids[1], "Verde"), (ids[2], "Preto")]));
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task Manual_draw_creates_three_named_teams_with_roles_colors_and_balance_metrics()
    {
        var s = await ScenarioAsync("84");
        await SetAdminLineRatingAsync(s, 5m);
        var draw = await ManualDrawAsync(s, ManualBody(DefaultManualTeams(s, ["Vermelho", "Preto", null])));

        Assert.Equal("manual-v1", draw.GetProperty("algorithmVersion").GetString());
        Assert.Equal("manual", draw.GetProperty("seed").GetString());
        Assert.Equal("Draft", draw.GetProperty("status").GetString());
        Assert.Equal(3, draw.GetProperty("teamCount").GetInt32());
        var teams = Teams(draw);
        Assert.Equal(["Time 1", "Time 2", "Time 3"], teams.Select(t => t.GetProperty("name").GetString()));
        Assert.Equal(["Vermelho", "Preto", null], teams.Select(t => t.GetProperty("color").GetString()));
        Assert.All(teams, t => Assert.Equal(3, t.GetProperty("members").GetArrayLength()));
        Assert.All(teams, t => Assert.Single(t.GetProperty("members").EnumerateArray(), m => m.GetProperty("role").GetString() == "Goalkeeper"));

        var allocated = teams.SelectMany(MembersOf).Select(m => m.Id).ToList();
        Assert.Equal(9, allocated.Count);
        Assert.Equal(9, allocated.Distinct().Count());
        Assert.Contains(s.AdminProfileId, allocated);
        Assert.All(s.Players.Values, p => Assert.Contains(p.ProfileId, allocated));

        Assert.Equal(3, draw.GetProperty("goalkeepersAssigned").GetInt32());
        Assert.Equal(2m, draw.GetProperty("goalkeeperSpread").GetDecimal());
        Assert.Equal(0m, draw.GetProperty("lineAverageSpread").GetDecimal());
        Assert.Equal(0m, draw.GetProperty("lineSumSpread").GetDecimal());
        Assert.Equal(0, draw.GetProperty("lineCountSpread").GetInt32());
        Assert.Equal(0, draw.GetProperty("totalCountSpread").GetInt32());
        Assert.False(draw.GetProperty("rosterChanged").GetBoolean());
        Assert.True(draw.GetProperty("canConfirm").GetBoolean());

        var match = await Json(await s.Admin.GetAsync($"/api/matches/{s.MatchId}"));
        Assert.Equal("RegistrationClosed", match.GetProperty("match").GetProperty("status").GetString());
        var current = await Json(await s.Admin.GetAsync($"/api/matches/{s.MatchId}/draw"));
        Assert.Equal("manual-v1", current.GetProperty("algorithmVersion").GetString());
        Assert.Equal(Composition(draw), Composition(current));
    }

    [Fact]
    public async Task Manual_draw_refuses_duplicate_player()
    {
        var s = await ScenarioAsync("85");
        var teams = DefaultManualTeams(s);
        var second = teams[1];
        second.Members.Add((s.Players["L1"].ProfileId, "Line"));
        teams[1] = second;
        var res = await s.Admin.PostAsJsonAsync($"/api/matches/{s.MatchId}/draw/manual", ManualBody(teams));
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
        Assert.Contains("repetid", (await Json(res)).GetProperty("detail").GetString(), StringComparison.OrdinalIgnoreCase);
        Assert.Equal(HttpStatusCode.NotFound, (await s.Admin.GetAsync($"/api/matches/{s.MatchId}/draw")).StatusCode);
    }

    [Fact]
    public async Task Manual_draw_refuses_missing_confirmed_player()
    {
        var s = await ScenarioAsync("86");
        var teams = DefaultManualTeams(s);
        var third = teams[2];
        third.Members.RemoveAll(m => m.Id == s.AdminProfileId);
        teams[2] = third;
        var res = await s.Admin.PostAsJsonAsync($"/api/matches/{s.MatchId}/draw/manual", ManualBody(teams));
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
        Assert.Contains("confirmad", (await Json(res)).GetProperty("detail").GetString(), StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task Manual_draw_refuses_non_confirmed_player()
    {
        var s = await ScenarioAsync("87");
        var outsider = NewClient();
        var reg = await outsider.PostAsJsonAsync("/api/auth/register", new { phone = "11987770001", displayName = "Fora", password = TestAuth.Password });
        var outsiderId = (await Json(reg)).GetProperty("playerProfileId").GetGuid();
        var teams = DefaultManualTeams(s);
        var third = teams[2];
        third.Members.Add((outsiderId, "Line"));
        teams[2] = third;
        var res = await s.Admin.PostAsJsonAsync($"/api/matches/{s.MatchId}/draw/manual", ManualBody(teams));
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
        Assert.Contains("confirmad", (await Json(res)).GetProperty("detail").GetString(), StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task Manual_draw_validates_team_count_colors_and_roles()
    {
        var s = await ScenarioAsync("88");
        var teams = DefaultManualTeams(s);

        var twoTeams = await s.Admin.PostAsJsonAsync($"/api/matches/{s.MatchId}/draw/manual", ManualBody(teams.Take(2)));
        Assert.Equal(HttpStatusCode.BadRequest, twoTeams.StatusCode);
        Assert.Contains("3 times", (await Json(twoTeams)).GetProperty("detail").GetString());

        var duplicateColor = await ManualDrawBodyAsync(s, ManualBody(DefaultManualTeams(s, ["Vermelho", "Vermelho", null])));
        Assert.Equal(HttpStatusCode.BadRequest, duplicateColor.StatusCode);
        Assert.Contains("cor", (await Json(duplicateColor)).GetProperty("detail").GetString(), StringComparison.OrdinalIgnoreCase);

        var invalidColor = await ManualDrawBodyAsync(s, ManualBody(DefaultManualTeams(s, ["Azul", null, null])));
        Assert.Equal(HttpStatusCode.BadRequest, invalidColor.StatusCode);

        var invalidRole = DefaultManualTeams(s);
        var first = invalidRole[0];
        first.Members[0] = (first.Members[0].Id, "Zagueiro");
        invalidRole[0] = first;
        var badRole = await ManualDrawBodyAsync(s, ManualBody(invalidRole));
        Assert.Equal(HttpStatusCode.BadRequest, badRole.StatusCode);

        var asPlayer = await s.Players["L1"].Client.PostAsJsonAsync($"/api/matches/{s.MatchId}/draw/manual", ManualBody(DefaultManualTeams(s)));
        Assert.Equal(HttpStatusCode.Forbidden, asPlayer.StatusCode);

        var stillAbsent = await s.Admin.GetAsync($"/api/matches/{s.MatchId}/draw");
        Assert.Equal(HttpStatusCode.NotFound, stillAbsent.StatusCode);
    }

    private static Task<HttpResponseMessage> ManualDrawBodyAsync(Scenario s, object body)
        => s.Admin.PostAsJsonAsync($"/api/matches/{s.MatchId}/draw/manual", body);

    [Fact]
    public async Task Manual_draw_and_roster_update_are_refused_after_match_starts_or_closes()
    {
        // Em andamento
        var inProgress = await ScenarioAsync("89");
        var draw = await DrawAsync(inProgress, "inicio");
        var drawId = draw.GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.OK, (await inProgress.Admin.PostAsync($"/api/matches/{inProgress.MatchId}/draw/{drawId}/confirm", null)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await inProgress.Admin.PostAsJsonAsync($"/api/matches/{inProgress.MatchId}/transition", new { status = "InProgress" })).StatusCode);
        var manualStarted = await inProgress.Admin.PostAsJsonAsync($"/api/matches/{inProgress.MatchId}/draw/manual", ManualBody(DefaultManualTeams(inProgress)));
        Assert.Equal(HttpStatusCode.BadRequest, manualStarted.StatusCode);
        var ids = Teams(draw).Select(t => t.GetProperty("id").GetGuid()).ToList();
        var rosterStarted = await inProgress.Admin.PutAsJsonAsync($"/api/matches/{inProgress.MatchId}/draws/{drawId}/roster",
            RosterBody([(ids[0], MembersOf(Teams(draw)[0])), (ids[1], MembersOf(Teams(draw)[1])), (ids[2], MembersOf(Teams(draw)[2]))]));
        Assert.Equal(HttpStatusCode.BadRequest, rosterStarted.StatusCode);

        // Concluída
        var completed = await ScenarioAsync("90");
        var doneDraw = await DrawAsync(completed, "fim");
        var doneId = doneDraw.GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.OK, (await completed.Admin.PostAsync($"/api/matches/{completed.MatchId}/draw/{doneId}/confirm", null)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await CloseScorelessAsync(completed, doneDraw, [])).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await ManualDrawBodyAsync(completed, ManualBody(DefaultManualTeams(completed)))).StatusCode);

        // Cancelada
        var cancelled = await ScenarioAsync("91");
        Assert.Equal(HttpStatusCode.OK, (await cancelled.Admin.PostAsJsonAsync($"/api/matches/{cancelled.MatchId}/transition", new { status = "Cancelled" })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await ManualDrawBodyAsync(cancelled, ManualBody(DefaultManualTeams(cancelled)))).StatusCode);
    }

    [Fact]
    public async Task Roster_update_moves_players_toggles_role_recomputes_metrics_and_invalidates_confirmation()
    {
        var s = await ScenarioAsync("92");
        await SetAdminLineRatingAsync(s, 5m);
        var draw = await ManualDrawAsync(s, ManualBody(DefaultManualTeams(s, ["Vermelho", "Preto", "Verde"])));
        var drawId = draw.GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.OK, (await s.Admin.PostAsync($"/api/matches/{s.MatchId}/draw/{drawId}/confirm", null)).StatusCode);
        var ids = Teams(draw).Select(t => t.GetProperty("id").GetGuid()).ToList();

        // G1 vira linha; L2 e L4 trocam de time; cores permanecem.
        var roster = RosterBody([
            (ids[0], new List<(Guid, string)> {
                (s.Players["G1"].ProfileId, "Line"), (s.Players["L1"].ProfileId, "Line"), (s.Players["L4"].ProfileId, "Line")
            }),
            (ids[1], new List<(Guid, string)> {
                (s.Players["G2"].ProfileId, "Goalkeeper"), (s.Players["L3"].ProfileId, "Line"), (s.Players["L2"].ProfileId, "Line")
            }),
            (ids[2], new List<(Guid, string)> {
                (s.Players["G3"].ProfileId, "Goalkeeper"), (s.Players["L5"].ProfileId, "Line"), (s.AdminProfileId, "Line")
            })
        ]);
        var res = await s.Admin.PutAsJsonAsync($"/api/matches/{s.MatchId}/draws/{drawId}/roster", roster);
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        var updated = await Json(res);

        Assert.Equal("Draft", updated.GetProperty("status").GetString());
        Assert.Equal(JsonValueKind.Null, updated.GetProperty("confirmedAt").ValueKind);
        Assert.Equal(["Vermelho", "Preto", "Verde"], Teams(updated).Select(t => t.GetProperty("color").GetString()));
        var teams = Teams(updated);
        Assert.Contains(MembersOf(teams[0]), m => m == (s.Players["G1"].ProfileId, "Line"));
        Assert.Contains(MembersOf(teams[0]), m => m == (s.Players["L4"].ProfileId, "Line"));
        Assert.Contains(MembersOf(teams[1]), m => m == (s.Players["L2"].ProfileId, "Line"));
        Assert.All(teams, t => Assert.Equal(3, t.GetProperty("members").GetArrayLength()));

        Assert.Equal(2, updated.GetProperty("goalkeepersAssigned").GetInt32());
        Assert.Equal(1m, updated.GetProperty("goalkeeperSpread").GetDecimal());
        Assert.Equal(0.33m, updated.GetProperty("lineAverageSpread").GetDecimal());
        Assert.Equal(1, updated.GetProperty("lineCountSpread").GetInt32());
        Assert.Contains(updated.GetProperty("warnings").EnumerateArray(), w => w.GetString()!.Contains("sem goleiro"));

        var match = await Json(await s.Admin.GetAsync($"/api/matches/{s.MatchId}"));
        Assert.Equal("RegistrationClosed", match.GetProperty("match").GetProperty("status").GetString());
        Assert.Equal(HttpStatusCode.NotFound, (await s.Players["L1"].Client.GetAsync($"/api/matches/{s.MatchId}/draw")).StatusCode);
    }

    [Fact]
    public async Task Roster_update_validates_composition_and_admin_scope()
    {
        var s = await ScenarioAsync("93");
        var draw = await ManualDrawAsync(s);
        var drawId = draw.GetProperty("id").GetGuid();
        var ids = Teams(draw).Select(t => t.GetProperty("id").GetGuid()).ToList();
        var baseTeams = Teams(draw);

        var duplicateTeams = new List<(Guid, List<(Guid, string)>)> {
            (ids[0], MembersOf(baseTeams[0])),
            (ids[1], [.. MembersOf(baseTeams[1]), (s.Players["L1"].ProfileId, "Line")]),
            (ids[2], MembersOf(baseTeams[2]))
        };
        var duplicate = await s.Admin.PutAsJsonAsync($"/api/matches/{s.MatchId}/draws/{drawId}/roster", RosterBody(duplicateTeams));
        Assert.Equal(HttpStatusCode.BadRequest, duplicate.StatusCode);

        var missingTeams = new List<(Guid, List<(Guid, string)>)> {
            (ids[0], MembersOf(baseTeams[0])),
            (ids[1], MembersOf(baseTeams[1])),
            (ids[2], MembersOf(baseTeams[2]).Where(m => m.Id != s.AdminProfileId).ToList())
        };
        var missing = await s.Admin.PutAsJsonAsync($"/api/matches/{s.MatchId}/draws/{drawId}/roster", RosterBody(missingTeams));
        Assert.Equal(HttpStatusCode.BadRequest, missing.StatusCode);

        var unknownTeam = await s.Admin.PutAsJsonAsync($"/api/matches/{s.MatchId}/draws/{drawId}/roster",
            RosterBody([(Guid.NewGuid(), MembersOf(baseTeams[0])), (ids[1], MembersOf(baseTeams[1])), (ids[2], MembersOf(baseTeams[2]))]));
        Assert.Equal(HttpStatusCode.BadRequest, unknownTeam.StatusCode);

        var asPlayer = await s.Players["L1"].Client.PutAsJsonAsync($"/api/matches/{s.MatchId}/draws/{drawId}/roster",
            RosterBody([(ids[0], MembersOf(baseTeams[0])), (ids[1], MembersOf(baseTeams[1])), (ids[2], MembersOf(baseTeams[2]))]));
        Assert.Equal(HttpStatusCode.Forbidden, asPlayer.StatusCode);

        var kept = await Json(await s.Admin.GetAsync($"/api/matches/{s.MatchId}/draw"));
        Assert.Equal(Composition(draw), Composition(kept));
    }

    [Fact]
    public async Task Group_team_colors_get_returns_catalog_and_default_active_colors_for_members()
    {
        var s = await ScenarioAsync("94");

        var admin = await Json(await s.Admin.GetAsync($"/api/groups/{s.GroupId}/team-colors"));
        Assert.Equal(["Vermelho", "Verde", "Laranja", "Preto"], admin.GetProperty("availableColors").EnumerateArray().Select(x => x.GetString()));
        Assert.Equal(["Vermelho", "Verde", "Laranja"], admin.GetProperty("activeColors").EnumerateArray().Select(x => x.GetString()));

        var member = await Json(await s.Players["L1"].Client.GetAsync($"/api/groups/{s.GroupId}/team-colors"));
        Assert.Equal(["Vermelho", "Verde", "Laranja"], member.GetProperty("activeColors").EnumerateArray().Select(x => x.GetString()));
    }

    [Fact]
    public async Task Group_team_colors_put_updates_active_colors_for_admin_only()
    {
        var s = await ScenarioAsync("95");

        var denied = await s.Players["L1"].Client.PutAsJsonAsync($"/api/groups/{s.GroupId}/team-colors",
            new { activeColors = new[] { "Preto", "Verde", "Laranja" } });
        Assert.Equal(HttpStatusCode.Forbidden, denied.StatusCode);

        var put = await s.Admin.PutAsJsonAsync($"/api/groups/{s.GroupId}/team-colors",
            new { activeColors = new[] { "Preto", "Verde", "Laranja" } });
        Assert.Equal(HttpStatusCode.OK, put.StatusCode);
        var body = await Json(put);
        Assert.Equal(["Preto", "Verde", "Laranja"], body.GetProperty("activeColors").EnumerateArray().Select(x => x.GetString()));
        Assert.Equal(["Vermelho", "Verde", "Laranja", "Preto"], body.GetProperty("availableColors").EnumerateArray().Select(x => x.GetString()));

        var reload = await Json(await s.Players["L1"].Client.GetAsync($"/api/groups/{s.GroupId}/team-colors"));
        Assert.Equal(["Preto", "Verde", "Laranja"], reload.GetProperty("activeColors").EnumerateArray().Select(x => x.GetString()));
    }

    [Theory]
    [InlineData("{\"activeColors\":[\"Preto\",\"Verde\"]}")]
    [InlineData("{\"activeColors\":[\"Preto\",\"Preto\",\"Verde\"]}")]
    [InlineData("{\"activeColors\":[\"Preto\",\"Verde\",\"Vermelho\",\"Laranja\"]}")]
    [InlineData("{\"activeColors\":[\"Preto\",\"Verde\",\"Azul\"]}")]
    [InlineData("{\"activeColors\":null}")]
    public async Task Group_team_colors_put_refuses_invalid_active_lists(string json)
    {
        var s = await ScenarioAsync("96");
        using var content = new StringContent(json, System.Text.Encoding.UTF8, "application/json");
        var res = await s.Admin.PutAsync($"/api/groups/{s.GroupId}/team-colors", content);
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
        var kept = await Json(await s.Admin.GetAsync($"/api/groups/{s.GroupId}/team-colors"));
        Assert.Equal(["Vermelho", "Verde", "Laranja"], kept.GetProperty("activeColors").EnumerateArray().Select(x => x.GetString()));
    }

    [Fact]
    public async Task Colors_update_rejects_duplicate_of_effective_legacy_color_on_untouched_team()
    {
        var s = await ScenarioAsync("97");
        var draw = await DrawAsync(s, "legado");
        var drawId = draw.GetProperty("id").GetGuid();
        var ids = Teams(draw).Select(t => t.GetProperty("id").GetGuid()).ToList();

        await using (var scope = _factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var legacyTeams = await db.MatchTeams.Where(t => t.TeamDrawId == drawId).OrderBy(t => t.SortOrder).ToListAsync();
            legacyTeams[0].Name = "Laranja";
            legacyTeams[0].Color = null;
            legacyTeams[1].Name = "Preto";
            legacyTeams[1].Color = null;
            legacyTeams[2].Name = "Time 3";
            legacyTeams[2].Color = null;
            await db.SaveChangesAsync();
        }

        var duplicate = await s.Admin.PutAsJsonAsync($"/api/matches/{s.MatchId}/draws/{drawId}/colors",
            ColorsBody([(ids[1], "Laranja")]));
        Assert.Equal(HttpStatusCode.BadRequest, duplicate.StatusCode);
        Assert.Contains("cor", (await Json(duplicate)).GetProperty("detail").GetString(), StringComparison.OrdinalIgnoreCase);

        var accepted = await s.Admin.PutAsJsonAsync($"/api/matches/{s.MatchId}/draws/{drawId}/colors",
            ColorsBody([(ids[1], "Verde")]));
        Assert.Equal(HttpStatusCode.OK, accepted.StatusCode);
        Assert.Equal("Verde", Teams(await Json(accepted))[1].GetProperty("color").GetString());
    }

    [Fact]
    public async Task Manual_draw_and_roster_refuse_non_goalkeeper_in_goal_role()
    {
        var s = await ScenarioAsync("98");
        var teams = DefaultManualTeams(s);
        var first = teams[0];
        first.Members[0] = (s.Players["G1"].ProfileId, "Line");
        first.Members[1] = (s.Players["L1"].ProfileId, "Goalkeeper");
        teams[0] = first;

        var badManual = await ManualDrawBodyAsync(s, ManualBody(teams));
        Assert.Equal(HttpStatusCode.BadRequest, badManual.StatusCode);
        Assert.Contains("apto para o gol", (await Json(badManual)).GetProperty("detail").GetString());

        var draw = await ManualDrawAsync(s);
        var drawId = draw.GetProperty("id").GetGuid();
        var ids = Teams(draw).Select(t => t.GetProperty("id").GetGuid()).ToList();
        var drawTeams = Teams(draw);
        var team0Members = MembersOf(drawTeams[0]).Select(m =>
            m.Id == s.Players["G1"].ProfileId ? (m.Id, "Line") :
            m.Id == s.Players["L1"].ProfileId ? (m.Id, "Goalkeeper") : m).ToList();
        var roster = RosterBody([
            (ids[0], team0Members),
            (ids[1], MembersOf(drawTeams[1])),
            (ids[2], MembersOf(drawTeams[2]))
        ]);

        var badRoster = await s.Admin.PutAsJsonAsync($"/api/matches/{s.MatchId}/draws/{drawId}/roster", roster);
        Assert.Equal(HttpStatusCode.BadRequest, badRoster.StatusCode);
        Assert.Contains("apto para o gol", (await Json(badRoster)).GetProperty("detail").GetString());

        var kept = await Json(await s.Admin.GetAsync($"/api/matches/{s.MatchId}/draw"));
        Assert.Equal(Composition(draw), Composition(kept));
    }

    [Fact]
    public async Task Colors_update_requires_explicit_color_field_and_rejects_conflicting_aliases()
    {
        var s = await ScenarioAsync("99");
        var draw = await DrawAsync(s, "parser-cores");
        var drawId = draw.GetProperty("id").GetGuid();
        var ids = Teams(draw).Select(t => t.GetProperty("id").GetGuid()).ToList();

        var assign = await s.Admin.PutAsJsonAsync($"/api/matches/{s.MatchId}/draws/{drawId}/colors",
            ColorsBody([(ids[0], "Vermelho")]));
        Assert.Equal(HttpStatusCode.OK, assign.StatusCode);

        var missing = await s.Admin.PutAsJsonAsync($"/api/matches/{s.MatchId}/draws/{drawId}/colors",
            new { teams = new[] { new { teamId = ids[0], colorr = "Verde" } } });
        Assert.Equal(HttpStatusCode.BadRequest, missing.StatusCode);
        var afterMissing = await Json(await s.Admin.GetAsync($"/api/matches/{s.MatchId}/draw"));
        Assert.Equal("Vermelho", Teams(afterMissing)[0].GetProperty("color").GetString());

        var conflict = await s.Admin.PutAsJsonAsync($"/api/matches/{s.MatchId}/draws/{drawId}/colors",
            new { teams = new[] { new { teamId = ids[0], color = "Verde", cor = "Preto" } } });
        Assert.Equal(HttpStatusCode.BadRequest, conflict.StatusCode);
        var afterConflict = await Json(await s.Admin.GetAsync($"/api/matches/{s.MatchId}/draw"));
        Assert.Equal("Vermelho", Teams(afterConflict)[0].GetProperty("color").GetString());

        var clear = await s.Admin.PutAsJsonAsync($"/api/matches/{s.MatchId}/draws/{drawId}/colors",
            new { teams = new[] { new { teamId = ids[0], color = "" } } });
        Assert.Equal(HttpStatusCode.OK, clear.StatusCode);
        Assert.Equal(JsonValueKind.Null, Teams(await Json(clear))[0].GetProperty("color").ValueKind);
    }

    [Fact]
    public async Task Colors_update_accepts_single_root_item_object_with_team_id_and_color()
    {
        var s = await ScenarioAsync("10");
        var draw = await DrawAsync(s, "item-raiz");
        var drawId = draw.GetProperty("id").GetGuid();
        var ids = Teams(draw).Select(t => t.GetProperty("id").GetGuid()).ToList();

        var res = await s.Admin.PutAsJsonAsync($"/api/matches/{s.MatchId}/draws/{drawId}/colors",
            new { teamId = ids[0], color = "Vermelho" });
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        Assert.Equal("Vermelho", Teams(await Json(res))[0].GetProperty("color").GetString());

        var cleared = await s.Admin.PutAsJsonAsync($"/api/matches/{s.MatchId}/draws/{drawId}/colors",
            new { teamId = ids[0], color = (string?)null });
        Assert.Equal(HttpStatusCode.OK, cleared.StatusCode);
        Assert.Equal(JsonValueKind.Null, Teams(await Json(cleared))[0].GetProperty("color").ValueKind);
    }

    [Fact]
    public async Task Colors_update_rejects_clearing_legacy_named_team_when_effective_color_duplicates_another()
    {
        var s = await ScenarioAsync("11");
        var draw = await DrawAsync(s, "legado-limpar");
        var drawId = draw.GetProperty("id").GetGuid();
        var ids = Teams(draw).Select(t => t.GetProperty("id").GetGuid()).ToList();

        await using (var scope = _factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var legacyTeams = await db.MatchTeams.Where(t => t.TeamDrawId == drawId).OrderBy(t => t.SortOrder).ToListAsync();
            legacyTeams[0].Name = "Laranja";
            legacyTeams[0].Color = "Vermelho";
            legacyTeams[1].Name = "Time 2";
            legacyTeams[1].Color = null;
            legacyTeams[2].Name = "Time 3";
            legacyTeams[2].Color = null;
            await db.SaveChangesAsync();
        }

        var duplicate = await s.Admin.PutAsJsonAsync($"/api/matches/{s.MatchId}/draws/{drawId}/colors",
            ColorsBody([(ids[0], null), (ids[1], "Laranja")]));
        Assert.Equal(HttpStatusCode.BadRequest, duplicate.StatusCode);
        Assert.Contains("cor", (await Json(duplicate)).GetProperty("detail").GetString(), StringComparison.OrdinalIgnoreCase);

        var kept = await Json(await s.Admin.GetAsync($"/api/matches/{s.MatchId}/draw"));
        Assert.Equal("Vermelho", Teams(kept)[0].GetProperty("color").GetString());
        Assert.Equal(JsonValueKind.Null, Teams(kept)[1].GetProperty("color").ValueKind);

        var accepted = await s.Admin.PutAsJsonAsync($"/api/matches/{s.MatchId}/draws/{drawId}/colors",
            ColorsBody([(ids[0], null), (ids[1], "Verde")]));
        Assert.Equal(HttpStatusCode.OK, accepted.StatusCode);
        var updated = await Json(accepted);
        Assert.Equal(["Laranja", "Verde", null], Teams(updated).Select(t => t.GetProperty("color").GetString()));
    }

    [Fact]
    public async Task Roster_update_promoting_new_goalkeeper_reflects_current_profile_ratings()
    {
        var s = await ScenarioAsync("12");
        var draw = await ManualDrawAsync(s);
        var drawId = draw.GetProperty("id").GetGuid();
        var ids = Teams(draw).Select(t => t.GetProperty("id").GetGuid()).ToList();
        var baseTeams = Teams(draw);

        var rating = await s.Admin.PutAsJsonAsync($"/api/groups/{s.GroupId}/players/{s.Players["L1"].ProfileId}/ratings",
            new { lineRating = 6.25m, canPlayGoalkeeper = true, goalkeeperRating = 9.75m });
        Assert.Equal(HttpStatusCode.OK, rating.StatusCode);

        var roster = RosterBody([
            (ids[0], new List<(Guid, string)> {
                (s.Players["L1"].ProfileId, "Goalkeeper"),
                (s.Players["G1"].ProfileId, "Line"),
                (s.Players["L2"].ProfileId, "Line")
            }),
            (ids[1], MembersOf(baseTeams[1])),
            (ids[2], MembersOf(baseTeams[2]))
        ]);
        var res = await s.Admin.PutAsJsonAsync($"/api/matches/{s.MatchId}/draws/{drawId}/roster", roster);
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        var updated = await Json(res);
        var teams = Teams(updated);

        Assert.Equal("L1", teams[0].GetProperty("goalkeeperName").GetString());
        Assert.Equal(9.75m, teams[0].GetProperty("goalkeeperRating").GetDecimal());
        Assert.Equal(3, updated.GetProperty("goalkeepersAssigned").GetInt32());
        Assert.Equal(2.75m, updated.GetProperty("goalkeeperSpread").GetDecimal());
        var promoted = teams[0].GetProperty("members").EnumerateArray()
            .Single(m => m.GetProperty("playerProfileId").GetGuid() == s.Players["L1"].ProfileId);
        Assert.Equal("Goalkeeper", promoted.GetProperty("role").GetString());
        Assert.Equal(6.25m, promoted.GetProperty("skillRating").GetDecimal());
        Assert.Equal(9.75m, promoted.GetProperty("goalkeeperRating").GetDecimal());
    }
}
