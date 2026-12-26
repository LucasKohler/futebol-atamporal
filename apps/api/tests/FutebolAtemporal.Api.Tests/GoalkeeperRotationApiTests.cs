using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;

namespace FutebolAtemporal.Api.Tests;

/// <summary>Rodízio de 4 goleiros: fora dos times no sorteio, em duplas que se alternam por partida.</summary>
public class GoalkeeperRotationApiTests : IClassFixture<WebApplicationFactory<Program>>
{
    private const string AdminPhone = "11999999999";
    private readonly WebApplicationFactory<Program> _factory;

    public GoalkeeperRotationApiTests(WebApplicationFactory<Program> factory)
    {
        _factory = factory.WithWebHostBuilder(builder =>
        {
            builder.UseSetting("Database:UseSqlite", "true");
            builder.UseSetting("ConnectionStrings:Default", $"Data Source=rotation-{Guid.NewGuid():N}.db");
            builder.UseSetting("Seed:AdminPhone", AdminPhone);
        });
    }

    private sealed record Scenario(HttpClient Admin, Guid GroupId, Guid MatchId, Dictionary<string, (HttpClient Client, Guid Id)> Players)
    {
        public List<Guid> Keepers => Players.Where(p => p.Key.StartsWith('G')).OrderBy(p => p.Key).Select(p => p.Value.Id).ToList();
        public string Url => $"/api/matches/{MatchId}";
    }

    private HttpClient NewClient() => _factory.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });

    private static async Task<JsonElement> Ok(Task<HttpResponseMessage> call)
    {
        var res = await call;
        Assert.True(res.IsSuccessStatusCode, $"{(int)res.StatusCode}: {await res.Content.ReadAsStringAsync()}");
        return await res.Content.ReadFromJsonAsync<JsonElement>();
    }

    private static async Task Refused(string part, Task<HttpResponseMessage> call)
    {
        var res = await call;
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
        Assert.Contains(part, (await res.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("detail").GetString());
    }

    private static Guid Id(JsonElement e, string name) => e.GetProperty(name).GetGuid();
    private static List<JsonElement> List(JsonElement e, string name) => e.GetProperty(name).EnumerateArray().ToList();
    private static List<Guid> Members(JsonElement team) => List(team, "members").Select(m => Id(m, "playerProfileId")).ToList();
    private static List<List<Guid>> Pairs(JsonElement draw) => List(draw, "goalkeeperPairs").Select(Members).ToList();

    /// <summary>G1 a G4 no gol; admin e L1 a L6 na linha.</summary>
    private async Task<Scenario> ScenarioAsync(string prefix)
    {
        var admin = NewClient();
        var login = await Ok(TestAuth.LoginAsync(admin, AdminPhone));
        var groupId = Id(login.GetProperty("memberships")[0], "groupId");
        var match = await Ok(admin.PostAsJsonAsync("/api/matches", new
        {
            groupId, title = $"Rodízio {prefix}", startsAt = new DateTimeOffset(2026, 11, 28, 12, 0, 0, TimeSpan.Zero),
            location = "Arena", playerLimit = 21, goalkeeperLimit = 4, openRegistrations = true
        }));
        var matchId = Id(match, "id");
        await Ok(admin.PostAsync($"/api/matches/{matchId}/join", null));
        var players = new Dictionary<string, (HttpClient, Guid)>();
        foreach (var (name, i) in new[] { "G1", "G2", "G3", "G4", "L1", "L2", "L3", "L4", "L5", "L6" }.Select((n, i) => (n, i)))
        {
            var c = NewClient();
            var id = Id(await Ok(c.PostAsJsonAsync("/api/auth/register", new { phone = $"1196{prefix}{i:D5}", displayName = name, password = TestAuth.Password })), "playerProfileId");
            if (name[0] == 'G')
                await Ok(admin.PutAsJsonAsync($"/api/groups/{groupId}/players/{id}/ratings", new { lineRating = 4m, canPlayGoalkeeper = true, goalkeeperRating = 7m }));
            await Ok(c.PostAsJsonAsync($"/api/matches/{matchId}/join", new { slot = name[0] == 'G' ? "Goalkeeper" : "Line" }));
            players[name] = (c, id);
        }
        return new Scenario(admin, groupId, matchId, players);
    }

    [Fact]
    public async Task Draw_leaves_four_goalkeepers_out_and_pairs_can_be_set_until_the_day_ends()
    {
        var s = await ScenarioAsync("11");
        var k = s.Keepers;
        var draw = await Ok(s.Admin.PostAsJsonAsync($"{s.Url}/draw", new { seed = "r" }));
        var drawId = Id(draw, "id");
        var teams = List(draw, "teams");

        Assert.Equal(3, teams.Count);
        Assert.Equal(7, teams.Sum(t => Members(t).Count));
        Assert.DoesNotContain(teams.SelectMany(Members), k.Contains);
        Assert.Equal([k[0], k[1]], Pairs(draw)[0]);
        Assert.Equal([k[2], k[3]], Pairs(draw)[1]);
        Assert.False(draw.GetProperty("rosterChanged").GetBoolean());
        Assert.True(draw.GetProperty("canConfirm").GetBoolean());
        Assert.DoesNotContain(List(draw, "warnings"), w => w.GetString()!.Contains("sem goleiro"));

        // Goleiro do rodízio não troca com jogador de time.
        await Refused("rodízio", s.Admin.PostAsJsonAsync($"{s.Url}/draw/{drawId}/swap", new { playerA = k[0], playerB = Members(teams[0])[0] }));

        await Ok(s.Admin.PostAsync($"{s.Url}/draw/{drawId}/confirm", null));
        var pairsUrl = $"{s.Url}/draws/{drawId}/goalkeeper-pairs";
        var changed = await Ok(s.Admin.PutAsJsonAsync(pairsUrl, new { pairs = new[] { new[] { k[0], k[3] }, new[] { k[1], k[2] } } }));
        Assert.Equal([k[0], k[3]], Pairs(changed)[0]);
        Assert.Equal([k[1], k[2]], Pairs(changed)[1]);
        Assert.Equal("Confirmed", changed.GetProperty("status").GetString());

        await Refused("sem repetir", s.Admin.PutAsJsonAsync(pairsUrl, new { pairs = new[] { new[] { k[0], k[0] }, new[] { k[1], k[2] } } }));
        await Refused("sem repetir", s.Admin.PutAsJsonAsync(pairsUrl, new { pairs = new[] { new[] { k[0], s.Players["L1"].Id }, new[] { k[1], k[2] } } }));
        await Refused("2 duplas", s.Admin.PutAsJsonAsync(pairsUrl, new { pairs = new[] { new[] { k[0], k[1], k[2], k[3] } } }));
        Assert.Equal(HttpStatusCode.Forbidden, (await s.Players["L1"].Client.PutAsJsonAsync(pairsUrl, new { pairs = Pairs(changed) })).StatusCode);

        // O jogador vê as duplas do sorteio confirmado, sem notas.
        var seen = await Ok(s.Players["L1"].Client.GetAsync($"{s.Url}/draw"));
        Assert.Equal(2, Pairs(seen).Count);
        Assert.Equal(JsonValueKind.Null, List(seen, "goalkeeperPairs")[0].GetProperty("members")[0].GetProperty("goalkeeperRating").ValueKind);
    }

    [Fact]
    public async Task Manual_lineup_ignores_the_four_goalkeepers_and_follows_the_list_when_one_leaves()
    {
        var s = await ScenarioAsync("12");
        var k = s.Keepers;
        var auto = await Ok(s.Admin.PostAsJsonAsync($"{s.Url}/draw", new { seed = "r" }));
        var line = List(auto, "teams").Select(Members).ToList();
        object Team(IEnumerable<Guid> ids, Guid? teamId = null, Guid? keeper = null) => new
        {
            teamId,
            members = ids.Select(id => new { playerProfileId = id, role = "Line" })
                .Concat(keeper is { } gk ? [new { playerProfileId = gk, role = "Goalkeeper" }] : []).ToArray()
        };

        await Refused("rodízio", s.Admin.PostAsJsonAsync($"{s.Url}/draw/manual", new { teams = new[] { Team(line[0], keeper: k[0]), Team(line[1]), Team(line[2]) } }));
        var manual = await Ok(s.Admin.PostAsJsonAsync($"{s.Url}/draw/manual", new { teams = line.Select(t => Team(t)).ToArray() }));
        var drawId = Id(manual, "id");
        var rosterUrl = $"{s.Url}/draws/{drawId}/roster";
        Assert.Equal(2, Pairs(manual).Count);
        Assert.False(manual.GetProperty("rosterChanged").GetBoolean());

        // Editar os times preserva as duplas já escolhidas.
        await Ok(s.Admin.PutAsJsonAsync($"{s.Url}/draws/{drawId}/goalkeeper-pairs", new { pairs = new[] { new[] { k[0], k[2] }, new[] { k[1], k[3] } } }));
        var ids = List(manual, "teams").Select(t => Id(t, "id")).ToList();
        var edited = await Ok(s.Admin.PutAsJsonAsync(rosterUrl, new { teams = line.Select((t, i) => Team(t, ids[i])).ToArray() }));
        Assert.Equal([k[0], k[2]], Pairs(edited)[0]);
        Assert.False(edited.GetProperty("rosterChanged").GetBoolean());

        // Um goleiro sai: com 3 não há rodízio, cada time recebe o seu.
        await Ok(s.Players["G4"].Client.PostAsync($"{s.Url}/leave", null));
        Assert.True((await Ok(s.Admin.GetAsync($"{s.Url}/draw"))).GetProperty("rosterChanged").GetBoolean());
        var three = await Ok(s.Admin.PutAsJsonAsync(rosterUrl, new { teams = line.Select((t, i) => Team(t, ids[i], k[i])).ToArray() }));
        Assert.Empty(Pairs(three));
        Assert.Equal(10, List(three, "teams").Sum(t => Members(t).Count));
        Assert.True(three.GetProperty("canConfirm").GetBoolean());
        await Refused("rodízio de goleiros", s.Admin.PutAsJsonAsync($"{s.Url}/draws/{drawId}/goalkeeper-pairs", new { pairs = new[] { new[] { k[0], k[2] }, new[] { k[1], k[3] } } }));
    }

    [Fact]
    public async Task Live_day_alternates_pairs_and_credits_goalkeepers_by_the_side_they_defended()
    {
        var s = await ScenarioAsync("13");
        var k = s.Keepers;
        var draw = await Ok(s.Admin.PostAsJsonAsync($"{s.Url}/draw", new { seed = "r" }));
        await Ok(s.Admin.PostAsync($"{s.Url}/draw/{Id(draw, "id")}/confirm", null));
        var (t1, t2, t3) = (Id(draw.GetProperty("teams")[0], "id"), Id(draw.GetProperty("teams")[1], "id"), Id(draw.GetProperty("teams")[2], "id"));
        var games = $"{s.Url}/live/games";

        var day = await Ok(s.Admin.GetAsync($"{s.Url}/live"));
        Assert.Equal(3, List(day, "teams").Count);
        var rotating = List(day, "players").Where(p => p.GetProperty("rotatingGoalkeeper").GetBoolean()).Select(p => Id(p, "playerProfileId")).ToList();
        Assert.Equal(k.Order(), rotating.Order());
        var first = day.GetProperty("suggestedNext");
        Assert.Equal(new[] { k[0], k[1] }.Order(), new[] { Id(first, "homeGoalkeeperId"), Id(first, "awayGoalkeeperId") }.Order());

        // Partida 1 com a escolha feita na hora; um goleiro não pode ficar nos dois lados.
        await Refused("goleiro diferente", s.Admin.PostAsJsonAsync(games, new { homeTeamId = t1, awayTeamId = t2, homeGoalkeeperId = k[0], awayGoalkeeperId = k[0], expectedVersion = 0 }));
        day = await Ok(s.Admin.PostAsJsonAsync(games, new { homeTeamId = t1, awayTeamId = t2, homeGoalkeeperId = k[0], awayGoalkeeperId = k[1], expectedVersion = 0 }));
        var g1 = Id(day.GetProperty("games")[0], "id");
        // Gol do goleiro do lado de fora: vale para o time que ele defende agora.
        day = await Ok(s.Admin.PostAsJsonAsync($"{games}/{g1}/goals", new { goalId = Guid.NewGuid(), playerProfileId = k[1], ownGoal = false, expectedVersion = 1 }));
        Assert.Equal((0, 1), (day.GetProperty("games")[0].GetProperty("homeScore").GetInt32(), day.GetProperty("games")[0].GetProperty("awayScore").GetInt32()));
        await Refused("não joga em nenhum", s.Admin.PostAsJsonAsync($"{games}/{g1}/goals", new { goalId = Guid.NewGuid(), playerProfileId = k[2], ownGoal = false, expectedVersion = 2 }));
        day = await Ok(s.Admin.PostAsJsonAsync($"{games}/{g1}/finish", new { expectedVersion = 2 }));

        // Partida 2: sem informar goleiros, entra a outra dupla. Termina empatada e o Time 3 vence nos pênaltis.
        var next = day.GetProperty("suggestedNext");
        Assert.Equal(new[] { k[2], k[3] }.Order(), new[] { Id(next, "homeGoalkeeperId"), Id(next, "awayGoalkeeperId") }.Order());
        day = await Ok(s.Admin.PostAsJsonAsync(games, new { homeTeamId = t2, awayTeamId = t3, expectedVersion = 3 }));
        var game2 = List(day, "games").Single(g => g.GetProperty("order").GetInt32() == 2);
        var (homeKeeper, awayKeeper) = (Id(game2, "homeGoalkeeperId"), Id(game2, "awayGoalkeeperId"));
        Assert.Equal(new[] { k[2], k[3] }.Order(), new[] { homeKeeper, awayKeeper }.Order());
        day = await Ok(s.Admin.PostAsJsonAsync($"{games}/{Id(game2, "id")}/finish", new
        {
            penaltyWinnerTeamId = t3, penaltySaves = new[] { new { goalkeeperProfileId = awayKeeper, count = 2 } }, expectedVersion = 4
        }));

        JsonElement Player(JsonElement from, Guid id) => List(from, "players").Single(p => Id(p, "playerProfileId") == id);
        Assert.Equal((1, 1, 0), (Player(day, k[1]).GetProperty("gamesWon").GetInt32(), Player(day, k[1]).GetProperty("goals").GetInt32(), Player(day, k[1]).GetProperty("teamGoalsConceded").GetInt32()));
        Assert.Equal((0, 1), (Player(day, k[0]).GetProperty("gamesWon").GetInt32(), Player(day, k[0]).GetProperty("teamGoalsConceded").GetInt32()));
        Assert.Equal((1, 2), (Player(day, awayKeeper).GetProperty("gamesWonOnPenalties").GetInt32(), Player(day, awayKeeper).GetProperty("penaltySaves").GetInt32()));

        // Editar sem mandar goleiros mantém os da partida; mandando, troca.
        day = await Ok(s.Admin.PutAsJsonAsync($"{games}/{Id(game2, "id")}", new
        {
            homeTeamId = t2, awayTeamId = t3, status = "Finished", goals = Array.Empty<object>(), penaltyWinnerTeamId = t3,
            penaltySaves = new[] { new { goalkeeperProfileId = awayKeeper, count = 1 } }, expectedVersion = 5
        }));
        Assert.Equal(awayKeeper, Id(List(day, "games").Single(g => g.GetProperty("order").GetInt32() == 2), "awayGoalkeeperId"));

        // Só um goleiro disponível: ele muda de lado e o outro fica vazio, sem herdar o goleiro antigo.
        async Task<JsonElement> SetKeepers(Guid? home, Guid? away, int version) => List(await Ok(s.Admin.PutAsJsonAsync($"{games}/{Id(game2, "id")}", new
        {
            homeTeamId = t2, awayTeamId = t3, status = "Finished", goals = Array.Empty<object>(), penaltyWinnerTeamId = t3,
            penaltySaves = new[] { new { goalkeeperProfileId = awayKeeper, count = 1 } }, homeGoalkeeperId = home, awayGoalkeeperId = away, expectedVersion = version
        })), "games").Single(g => g.GetProperty("order").GetInt32() == 2);
        var moved = await SetKeepers(awayKeeper, null, 6);
        Assert.Equal(awayKeeper, Id(moved, "homeGoalkeeperId"));
        Assert.Equal(JsonValueKind.Null, moved.GetProperty("awayGoalkeeperId").ValueKind);
        await SetKeepers(homeKeeper, awayKeeper, 7);

        var closed = await Ok(s.Admin.PostAsJsonAsync($"{s.Url}/result/round", new { expectedLiveVersion = 8, bestGoalkeeperProfileIds = new[] { awayKeeper } }));
        Assert.Equal(3, List(closed, "teams").Count);
        Assert.Equal(11, List(closed, "participants").Count);

        // Correção vinda de um aparelho com a versão antiga do app (sem goleiros) não perde quem jogou.
        var corrected = await Ok(s.Admin.PutAsJsonAsync($"{s.Url}/result/round", new
        {
            reason = "ajuste de defesas",
            games = List(closed, "games").Select(g => new
            {
                id = Id(g, "id"), homeTeamId = Id(g, "homeTeamId"), awayTeamId = Id(g, "awayTeamId"),
                homeScore = g.GetProperty("homeScore").GetInt32(), awayScore = g.GetProperty("awayScore").GetInt32(),
                penaltyWinnerTeamId = g.GetProperty("penaltyWinnerTeamId").Deserialize<Guid?>()
            }).ToArray(),
            goals = new[] { new { game = 1, playerProfileId = k[1], ownGoal = false } }
        }));
        Assert.Equal(k[1], Id(corrected.GetProperty("games")[0], "awayGoalkeeperId"));

        // Ranking e temporada leem a súmula sem confundir a dupla com um time.
        var season = await Ok(s.Admin.GetAsync($"/api/groups/{s.GroupId}/season?year=2026"));
        var row = List(season, "players").Single(p => Id(p, "playerProfileId") == k[1]);
        Assert.Equal((1, 0, 1), (row.GetProperty("gamesWon").GetInt32(), row.GetProperty("roundsWon").GetInt32(), row.GetProperty("goals").GetInt32()));
        var ranking = await Ok(s.Admin.GetAsync($"/api/groups/{s.GroupId}/rankings"));
        Assert.Equal(0, ranking.EnumerateArray().Single(p => Id(p, "playerProfileId") == k[1]).GetProperty("losses").GetInt32());
    }
}
