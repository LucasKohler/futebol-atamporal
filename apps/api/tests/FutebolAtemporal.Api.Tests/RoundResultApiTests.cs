using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FutebolAtemporal.Domain.Entities;
using FutebolAtemporal.Domain.Enums;
using FutebolAtemporal.Infrastructure.Persistence;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace FutebolAtemporal.Api.Tests;

/// <summary>Tarefas 12/13: súmula de três cores, prêmios, correção auditada, artilharia mensal/anual e legado A/B.</summary>
public class RoundResultApiTests : IClassFixture<WebApplicationFactory<Program>>
{
    private const string AdminPhone = "11999999999";
    private readonly WebApplicationFactory<Program> _factory;

    public RoundResultApiTests(WebApplicationFactory<Program> factory)
    {
        _factory = factory.WithWebHostBuilder(builder =>
        {
            builder.UseSetting("Database:UseSqlite", "true");
            builder.UseSetting("ConnectionStrings:Default", $"Data Source=round-{Guid.NewGuid():N}.db");
            builder.UseSetting("Seed:AdminPhone", AdminPhone);
        });
    }

    private HttpClient NewClient() => _factory.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });
    private static async Task<JsonElement> Json(HttpResponseMessage res) => await res.Content.ReadFromJsonAsync<JsonElement>();

    private sealed record Team(Guid Id, string Color, Guid Keeper, List<Guid> Line);
    private sealed record Round(HttpClient Admin, HttpClient Player, Guid GroupId, Guid MatchId, List<Team> Teams, Dictionary<Guid, string> Names);

    /// <summary>Admin + 8 fictícios (G1..G3 aptos ao gol), sorteio confirmado e partida em andamento.</summary>
    private async Task<Round> RoundAsync(string prefix, DateTimeOffset? startsAt = null)
    {
        var admin = NewClient();
        var login = await TestAuth.LoginAsync(admin, AdminPhone);
        var groupId = (await Json(login)).GetProperty("memberships")[0].GetProperty("groupId").GetGuid();
        var create = await admin.PostAsJsonAsync("/api/matches", new
        {
            groupId, title = "Rodada", startsAt = startsAt ?? DateTimeOffset.UtcNow.AddDays(1), location = "Arena", playerLimit = 20, openRegistrations = true
        });
        var matchId = (await Json(create)).GetProperty("id").GetGuid();
        await admin.PostAsync($"/api/matches/{matchId}/join", null);

        HttpClient? player = null;
        foreach (var (name, i) in new[] { "G1", "G2", "G3", "L1", "L2", "L3", "L4", "L5" }.Select((n, i) => (n, i)))
        {
            var c = NewClient();
            var reg = await c.PostAsJsonAsync("/api/auth/register", new { phone = $"1198{prefix}{i:D5}", displayName = name, password = TestAuth.Password });
            var id = (await Json(reg)).GetProperty("playerProfileId").GetGuid();
            if (name.StartsWith('G'))
            {
                Assert.Equal(HttpStatusCode.OK, (await admin.PutAsJsonAsync($"/api/groups/{groupId}/players/{id}/ratings", new { lineRating = 4m, canPlayGoalkeeper = true, goalkeeperRating = 7m })).StatusCode);
                Assert.Equal(HttpStatusCode.OK, (await c.PostAsJsonAsync($"/api/matches/{matchId}/join", new { slot = "Goalkeeper" })).StatusCode);
            }
            else
            {
                Assert.Equal(HttpStatusCode.OK, (await c.PostAsync($"/api/matches/{matchId}/join", null)).StatusCode);
            }
            player ??= c;
        }

        var draw = await Json(await admin.PostAsJsonAsync($"/api/matches/{matchId}/draw", new { seed = prefix }));
        var drawId = draw.GetProperty("id").GetGuid();
        var teamColors = new[] { "Laranja", "Preto", "Verde" };
        var orderedTeams = draw.GetProperty("teams").EnumerateArray().OrderBy(t => t.GetProperty("sortOrder").GetInt32()).ToList();
        var colorRes = await admin.PutAsJsonAsync($"/api/matches/{matchId}/draws/{drawId}/colors", new
        {
            teams = orderedTeams.Select((t, i) => new { teamId = t.GetProperty("id").GetGuid(), color = teamColors[i] }).ToArray()
        });
        Assert.Equal(HttpStatusCode.OK, colorRes.StatusCode);
        draw = await Json(colorRes);
        Assert.Equal(HttpStatusCode.OK, (await admin.PostAsync($"/api/matches/{matchId}/draw/{drawId}/confirm", null)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await admin.PostAsJsonAsync($"/api/matches/{matchId}/transition", new { status = "InProgress" })).StatusCode);

        var names = new Dictionary<Guid, string>();
        var teams = draw.GetProperty("teams").EnumerateArray().Select(t =>
        {
            var members = t.GetProperty("members").EnumerateArray().ToList();
            foreach (var m in members) names[m.GetProperty("playerProfileId").GetGuid()] = m.GetProperty("displayName").GetString()!;
            return new Team(
                t.GetProperty("id").GetGuid(),
                t.GetProperty("color").GetString()!,
                members.Single(m => m.GetProperty("role").GetString() == "Goalkeeper").GetProperty("playerProfileId").GetGuid(),
                members.Where(m => m.GetProperty("role").GetString() == "Line").Select(m => m.GetProperty("playerProfileId").GetGuid()).ToList());
        }).ToList();
        return new Round(admin, player!, groupId, matchId, teams, names);
    }

    /// <summary>Laranja 2x1 Preto · Preto 0x0 Verde · Verde 1x0 Laranja (gol contra de um laranja).</summary>
    private static object Sheet(Round r, Guid? bestPlayer = null, Guid? bestKeeper = null, string? reason = null, Guid? scorerOverride = null,
        IReadOnlyList<Guid>? bestPlayers = null, IReadOnlyList<Guid>? bestKeepers = null)
    {
        var (red, black, green) = (r.Teams[0], r.Teams[1], r.Teams[2]);
        return new
        {
            presence = Array.Empty<object>(),
            games = new[]
            {
                new { homeTeamId = red.Id, awayTeamId = black.Id, homeScore = 2, awayScore = 1, penaltyWinnerTeamId = (Guid?)null },
                new { homeTeamId = black.Id, awayTeamId = green.Id, homeScore = 0, awayScore = 0, penaltyWinnerTeamId = (Guid?)green.Id },
                new { homeTeamId = green.Id, awayTeamId = red.Id, homeScore = 1, awayScore = 0, penaltyWinnerTeamId = (Guid?)null }
            },
            goals = new[]
            {
                new { game = 1, playerProfileId = scorerOverride ?? red.Line[0], ownGoal = false },
                new { game = 1, playerProfileId = scorerOverride ?? red.Line[0], ownGoal = false },
                new { game = 1, playerProfileId = black.Line[0], ownGoal = false },
                new { game = 3, playerProfileId = red.Line[^1], ownGoal = true }
            },
            bestPlayerProfileId = bestPlayer,
            bestGoalkeeperProfileId = bestKeeper,
            bestPlayerProfileIds = bestPlayers,
            bestGoalkeeperProfileIds = bestKeepers,
            notes = "Rodada fictícia",
            reason
        };
    }

    private static async Task<JsonElement> Season(HttpClient c, Guid groupId, int year, int? month)
        => await Json(await c.GetAsync($"/api/groups/{groupId}/season?year={year}" + (month is null ? "" : $"&month={month}")));

    [Fact]
    public async Task Close_three_color_round_with_goals_own_goal_and_awards()
    {
        var r = await RoundAsync("51");
        var (red, black, green) = (r.Teams[0], r.Teams[1], r.Teams[2]);
        var close = await r.Admin.PostAsJsonAsync($"/api/matches/{r.MatchId}/result/round", Sheet(r, red.Line[0], black.Keeper));
        Assert.Equal(HttpStatusCode.OK, close.StatusCode);
        var round = await Json(close);

        Assert.False(round.GetProperty("isLegacy").GetBoolean());
        Assert.Equal(1, round.GetProperty("revision").GetInt32());
        var teams = round.GetProperty("teams").EnumerateArray().ToDictionary(t => t.GetProperty("color").GetString()!);
        Assert.Equal((1, 0, 1, 1), (teams["Laranja"].GetProperty("wins").GetInt32(), teams["Laranja"].GetProperty("draws").GetInt32(),
            teams["Laranja"].GetProperty("losses").GetInt32(), teams["Laranja"].GetProperty("points").GetInt32()));
        Assert.Equal(2, teams["Verde"].GetProperty("points").GetInt32()); // 1 vitória normal + 1 nos pênaltis (Opção A)
        Assert.True(teams["Verde"].GetProperty("isRoundWinner").GetBoolean());
        Assert.False(teams["Laranja"].GetProperty("isRoundWinner").GetBoolean());

        var participants = round.GetProperty("participants").EnumerateArray().ToDictionary(p => p.GetProperty("playerProfileId").GetGuid());
        Assert.Equal(2, participants[red.Line[0]].GetProperty("goals").GetInt32());
        Assert.Equal(0, participants[red.Line[^1]].GetProperty("goals").GetInt32());
        Assert.Equal(1, participants[red.Line[^1]].GetProperty("ownGoals").GetInt32());
        Assert.True(participants[black.Keeper].GetProperty("playedGoalkeeper").GetBoolean());
        Assert.Equal(r.Names[black.Keeper], round.GetProperty("bestGoalkeeperName").GetString());

        var match = await Json(await r.Admin.GetAsync($"/api/matches/{r.MatchId}"));
        Assert.Equal("Completed", match.GetProperty("match").GetProperty("status").GetString());

        var year = DateTime.UtcNow.AddHours(-3).AddDays(1).Year;
        var season = await Season(r.Player, r.GroupId, year, null);
        var leader = season.GetProperty("yearScorers")[0];
        Assert.Equal(red.Line[0], leader.GetProperty("playerProfileId").GetGuid());
        Assert.Equal(2, leader.GetProperty("goals").GetInt32());
        Assert.DoesNotContain(season.GetProperty("yearScorers").EnumerateArray(), s => s.GetProperty("playerProfileId").GetGuid() == red.Line[^1]);
        var verde = season.GetProperty("colors").EnumerateArray().Single(c => c.GetProperty("color").GetString() == "Verde");
        Assert.Equal(1, verde.GetProperty("roundsWon").GetInt32());
        var keeperRow = season.GetProperty("players").EnumerateArray().Single(p => p.GetProperty("playerProfileId").GetGuid() == black.Keeper);
        Assert.Equal(1, keeperRow.GetProperty("bestGoalkeeper").GetInt32());

        // Fechar de novo não é permitido: mudanças só pela correção.
        Assert.Equal(HttpStatusCode.BadRequest, (await r.Admin.PostAsJsonAsync($"/api/matches/{r.MatchId}/result/round", Sheet(r))).StatusCode);
    }

    [Fact]
    public async Task Invalid_sheets_are_refused_and_nothing_is_saved()
    {
        var r = await RoundAsync("52");
        var (red, black) = (r.Teams[0], r.Teams[1]);

        // Gols que não fecham o placar.
        var bad = await r.Admin.PostAsJsonAsync($"/api/matches/{r.MatchId}/result/round", new
        {
            games = new[] { new { homeTeamId = red.Id, awayTeamId = black.Id, homeScore = 3, awayScore = 0 } },
            goals = new[] { new { game = 1, playerProfileId = red.Line[0], ownGoal = false } },
            presence = Array.Empty<object>()
        });
        Assert.Equal(HttpStatusCode.BadRequest, bad.StatusCode);
        Assert.Contains("não fecham o placar", (await Json(bad)).GetProperty("detail").GetString());

        // Melhor Goleiro que não atuou no gol.
        var keeper = await r.Admin.PostAsJsonAsync($"/api/matches/{r.MatchId}/result/round", Sheet(r, bestKeeper: red.Line[1]));
        Assert.Equal(HttpStatusCode.BadRequest, keeper.StatusCode);
        Assert.Contains("atuado no gol", (await Json(keeper)).GetProperty("detail").GetString());

        // Gol de jogador marcado ausente.
        var absent = await r.Admin.PostAsJsonAsync($"/api/matches/{r.MatchId}/result/round", new
        {
            games = new[] { new { homeTeamId = red.Id, awayTeamId = black.Id, homeScore = 1, awayScore = 0 } },
            goals = new[] { new { game = 1, playerProfileId = red.Line[0], ownGoal = false } },
            presence = new[] { new { playerProfileId = red.Line[0], present = false } }
        });
        Assert.Equal(HttpStatusCode.BadRequest, absent.StatusCode);

        // Jogador comum não fecha.
        Assert.Equal(HttpStatusCode.Forbidden, (await r.Player.PostAsJsonAsync($"/api/matches/{r.MatchId}/result/round", Sheet(r))).StatusCode);

        var match = await Json(await r.Admin.GetAsync($"/api/matches/{r.MatchId}"));
        Assert.Equal("InProgress", match.GetProperty("match").GetProperty("status").GetString());
        Assert.Equal(HttpStatusCode.NotFound, (await r.Admin.GetAsync($"/api/matches/{r.MatchId}/result/round")).StatusCode);
    }

    [Fact]
    public async Task Correction_requires_reason_keeps_previous_revision_and_never_double_counts()
    {
        var r = await RoundAsync("53");
        var (red, black) = (r.Teams[0], r.Teams[1]);
        Assert.Equal(HttpStatusCode.OK, (await r.Admin.PostAsJsonAsync($"/api/matches/{r.MatchId}/result/round", Sheet(r, red.Line[0]))).StatusCode);

        var noReason = await r.Admin.PutAsJsonAsync($"/api/matches/{r.MatchId}/result/round", Sheet(r, black.Line[0], scorerOverride: red.Line[1]));
        Assert.Equal(HttpStatusCode.BadRequest, noReason.StatusCode);
        Assert.Contains("motivo", (await Json(noReason)).GetProperty("detail").GetString());

        // Corrige: os 2 gols do 1º jogo eram de outro laranja; Melhor Jogador muda.
        var fix = await r.Admin.PutAsJsonAsync($"/api/matches/{r.MatchId}/result/round",
            Sheet(r, black.Line[0], reason: "Autor dos gols lançado errado", scorerOverride: red.Line[1]));
        Assert.Equal(HttpStatusCode.OK, fix.StatusCode);
        var current = await Json(fix);
        Assert.Equal(2, current.GetProperty("revision").GetInt32());
        var revisions = current.GetProperty("revisions").EnumerateArray().ToList();
        Assert.Equal(2, revisions.Count);
        Assert.Equal("Autor dos gols lançado errado", revisions[1].GetProperty("reason").GetString());

        var year = DateTime.UtcNow.AddHours(-3).AddDays(1).Year;
        var season = await Season(r.Admin, r.GroupId, year, null);
        var scorers = season.GetProperty("yearScorers").EnumerateArray().ToList();
        Assert.Equal(red.Line[1], scorers[0].GetProperty("playerProfileId").GetGuid());
        Assert.Equal(2, scorers[0].GetProperty("goals").GetInt32());
        Assert.DoesNotContain(scorers, s => s.GetProperty("playerProfileId").GetGuid() == red.Line[0]);
        Assert.Equal(3, scorers.Sum(s => s.GetProperty("goals").GetInt32())); // 3 gols normais, uma vez só
        var players = season.GetProperty("players").EnumerateArray().ToDictionary(p => p.GetProperty("playerProfileId").GetGuid());
        Assert.Equal(0, players[red.Line[0]].GetProperty("bestPlayer").GetInt32());
        Assert.Equal(1, players[black.Line[0]].GetProperty("bestPlayer").GetInt32());

        // Ranking antigo também reflete só a revisão vigente.
        var ranks = await Json(await r.Admin.GetAsync($"/api/groups/{r.GroupId}/rankings?sortBy=motm"));
        Assert.Equal(1, ranks.EnumerateArray().Sum(x => x.GetProperty("manOfTheMatch").GetInt32()));

        // Revisão anterior consultável pelo admin; jogador só vê a vigente.
        var old = await Json(await r.Admin.GetAsync($"/api/matches/{r.MatchId}/result/round?revision=1"));
        Assert.False(old.GetProperty("isCurrentRevision").GetBoolean());
        Assert.Equal(red.Line[0], old.GetProperty("bestPlayerProfileId").GetGuid());
        Assert.Equal(HttpStatusCode.Forbidden, (await r.Player.GetAsync($"/api/matches/{r.MatchId}/result/round?revision=1")).StatusCode);
        var playerView = await Json(await r.Player.GetAsync($"/api/matches/{r.MatchId}/result/round"));
        Assert.Empty(playerView.GetProperty("revisions").EnumerateArray());
    }

    [Fact]
    public async Task Scorers_use_local_game_date_and_share_leadership_on_ties()
    {
        // 01/12/2026 01:30 UTC = 30/11/2026 22:30 em São Paulo: conta para novembro.
        var r = await RoundAsync("54", new DateTimeOffset(2026, 12, 1, 1, 30, 0, TimeSpan.Zero));
        var (red, black) = (r.Teams[0], r.Teams[1]);
        var sheet = new
        {
            presence = Array.Empty<object>(),
            games = new[] { new { homeTeamId = red.Id, awayTeamId = black.Id, homeScore = 1, awayScore = 1, penaltyWinnerTeamId = red.Id } },
            goals = new[]
            {
                new { game = 1, playerProfileId = red.Line[0], ownGoal = false },
                new { game = 1, playerProfileId = black.Line[0], ownGoal = false }
            }
        };
        Assert.Equal(HttpStatusCode.OK, (await r.Admin.PostAsJsonAsync($"/api/matches/{r.MatchId}/result/round", sheet)).StatusCode);

        var nov = await Season(r.Player, r.GroupId, 2026, 11);
        var monthScorers = nov.GetProperty("monthScorers").EnumerateArray().ToList();
        Assert.Equal(2, monthScorers.Count);
        Assert.All(monthScorers, s =>
        {
            Assert.Equal(1, s.GetProperty("position").GetInt32());
            Assert.True(s.GetProperty("isLeader").GetBoolean());
        });
        Assert.Equal("2026-11-30", nov.GetProperty("rounds")[0].GetProperty("localDate").GetString());
        Assert.Single(nov.GetProperty("rounds")[0].GetProperty("winnerColors").EnumerateArray()); // Laranja venceu nos pênaltis

        var dec = await Season(r.Player, r.GroupId, 2026, 12);
        Assert.Empty(dec.GetProperty("monthScorers").EnumerateArray());
        Assert.Equal(2, dec.GetProperty("yearScorers").GetArrayLength());
    }

    [Fact]
    public async Task Year_boundary_uses_group_local_date_not_utc()
    {
        // Regressão do QA (corte 3): 01/01/2027 01:30 UTC ainda é 31/12/2026 em São Paulo.
        var r = await RoundAsync("55", new DateTimeOffset(2027, 1, 1, 1, 30, 0, TimeSpan.Zero));
        var (red, black) = (r.Teams[0], r.Teams[1]);
        var sheet = new
        {
            presence = Array.Empty<object>(),
            games = new[] { new { homeTeamId = red.Id, awayTeamId = black.Id, homeScore = 1, awayScore = 0 } },
            goals = new[] { new { game = 1, playerProfileId = red.Line[0], ownGoal = false } }
        };
        Assert.Equal(HttpStatusCode.OK, (await r.Admin.PostAsJsonAsync($"/api/matches/{r.MatchId}/result/round", sheet)).StatusCode);

        var dec = await Season(r.Player, r.GroupId, 2026, 12);
        Assert.Equal(red.Line[0], dec.GetProperty("monthScorers")[0].GetProperty("playerProfileId").GetGuid());
        Assert.Single(dec.GetProperty("yearScorers").EnumerateArray());
        Assert.Equal("2026-12-31", dec.GetProperty("rounds")[0].GetProperty("localDate").GetString());

        var jan = await Season(r.Player, r.GroupId, 2027, 1);
        Assert.Empty(jan.GetProperty("monthScorers").EnumerateArray());
        Assert.Empty(jan.GetProperty("yearScorers").EnumerateArray());
        Assert.Empty(jan.GetProperty("rounds").EnumerateArray());

        // rankings-ui (Histórico): all=true ignora ano e mês e soma todo o período.
        var all = await Json(await r.Player.GetAsync($"/api/groups/{r.GroupId}/season?year=2027&month=1&all=true"));
        Assert.Single(all.GetProperty("rounds").EnumerateArray());
        Assert.Equal(JsonValueKind.Null, all.GetProperty("month").ValueKind);
        Assert.Equal(1, all.GetProperty("players").EnumerateArray().Sum(p => p.GetProperty("goals").GetInt32()));
    }

    [Fact]
    public async Task Multiple_award_winners_are_exposed_and_count_in_rankings_and_season()
    {
        var r = await RoundAsync("56", new DateTimeOffset(2026, 11, 20, 12, 0, 0, TimeSpan.Zero));
        var (red, black) = (r.Teams[0], r.Teams[1]);
        var bestPlayers = new[] { red.Line[0], black.Line[0], red.Line[0] };
        var bestKeepers = new[] { red.Keeper, black.Keeper };

        var close = await r.Admin.PostAsJsonAsync($"/api/matches/{r.MatchId}/result/round",
            Sheet(r, bestPlayers: bestPlayers, bestKeepers: bestKeepers));
        Assert.Equal(HttpStatusCode.OK, close.StatusCode);
        var round = await Json(close);

        var expectedPlayers = new[] { red.Line[0], black.Line[0] };
        var expectedKeepers = new[] { red.Keeper, black.Keeper };
        Assert.Equal(expectedPlayers, round.GetProperty("bestPlayerProfileIds").EnumerateArray().Select(x => x.GetGuid()).ToArray());
        Assert.Equal(expectedKeepers, round.GetProperty("bestGoalkeeperProfileIds").EnumerateArray().Select(x => x.GetGuid()).ToArray());
        Assert.Equal(expectedPlayers.Select(id => r.Names[id]).ToArray(),
            round.GetProperty("bestPlayerNames").EnumerateArray().Select(x => x.GetString()).ToArray());
        Assert.Equal(expectedKeepers.Select(id => r.Names[id]).ToArray(),
            round.GetProperty("bestGoalkeeperNames").EnumerateArray().Select(x => x.GetString()).ToArray());
        Assert.Equal(red.Line[0], round.GetProperty("bestPlayerProfileId").GetGuid());
        Assert.Equal(r.Names[red.Line[0]], round.GetProperty("bestPlayerName").GetString());
        Assert.Equal(red.Keeper, round.GetProperty("bestGoalkeeperProfileId").GetGuid());
        Assert.Equal(r.Names[red.Keeper], round.GetProperty("bestGoalkeeperName").GetString());

        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var awards = await db.PlayerAwards.Where(a => a.MatchId == r.MatchId).ToListAsync();
            Assert.Equal(2, awards.Count(a => a.Type == AwardType.ManOfTheMatch));
            Assert.Equal(2, awards.Count(a => a.Type == AwardType.BestGoalkeeper));
        }

        var season = await Season(r.Player, r.GroupId, 2026, 11);
        var seasonPlayers = season.GetProperty("players").EnumerateArray().ToDictionary(p => p.GetProperty("playerProfileId").GetGuid());
        Assert.Equal(1, seasonPlayers[red.Line[0]].GetProperty("bestPlayer").GetInt32());
        Assert.Equal(1, seasonPlayers[black.Line[0]].GetProperty("bestPlayer").GetInt32());
        Assert.Equal(1, seasonPlayers[red.Keeper].GetProperty("bestGoalkeeper").GetInt32());
        Assert.Equal(1, seasonPlayers[black.Keeper].GetProperty("bestGoalkeeper").GetInt32());

        var ranks = await Json(await r.Player.GetAsync($"/api/groups/{r.GroupId}/rankings?sortBy=motm"));
        var byId = ranks.EnumerateArray().ToDictionary(x => x.GetProperty("playerProfileId").GetGuid());
        Assert.Equal(1, byId[red.Line[0]].GetProperty("manOfTheMatch").GetInt32());
        Assert.Equal(1, byId[black.Line[0]].GetProperty("manOfTheMatch").GetInt32());
        Assert.Equal(1, byId[red.Keeper].GetProperty("bestGoalkeeper").GetInt32());
        Assert.Equal(1, byId[black.Keeper].GetProperty("bestGoalkeeper").GetInt32());
    }

    [Fact]
    public async Task Legacy_result_returns_first_selected_award_winner_in_round_order()
    {
        var r = await RoundAsync("63", new DateTimeOffset(2026, 11, 23, 12, 0, 0, TimeSpan.Zero));
        var (red, black) = (r.Teams[0], r.Teams[1]);
        var first = black.Line[0];
        var second = red.Line[0];

        var close = await r.Admin.PostAsJsonAsync($"/api/matches/{r.MatchId}/result/round",
            Sheet(r, bestPlayers: [first, second], bestKeepers: [black.Keeper, red.Keeper]));
        Assert.Equal(HttpStatusCode.OK, close.StatusCode);
        var closeRound = await Json(close);
        Assert.Equal(first, closeRound.GetProperty("bestPlayerProfileId").GetGuid());
        Assert.Equal([first, second], closeRound.GetProperty("bestPlayerProfileIds").EnumerateArray().Select(x => x.GetGuid()).ToArray());

        var round = await Json(await r.Player.GetAsync($"/api/matches/{r.MatchId}/result/round"));
        Assert.Equal(first, round.GetProperty("bestPlayerProfileId").GetGuid());

        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var awards = (await db.PlayerAwards.AsNoTracking()
                    .Where(a => a.MatchId == r.MatchId && a.Type == AwardType.ManOfTheMatch)
                    .ToListAsync())
                .OrderBy(a => a.CreatedAt).ThenBy(a => a.Id).ToList();
            Assert.Equal([first, second], awards.Select(a => a.PlayerProfileId).ToArray());
            Assert.True(awards[0].CreatedAt < awards[1].CreatedAt);
        }

        var legacy = await r.Player.GetAsync($"/api/matches/{r.MatchId}/result");
        Assert.Equal(HttpStatusCode.OK, legacy.StatusCode);
        var result = await Json(legacy);
        Assert.Equal(first, result.GetProperty("manOfTheMatchPlayerProfileId").GetGuid());
    }

    [Fact]
    public async Task Legacy_scalar_awards_map_to_lists_and_explicit_empty_lists_clear_awards()
    {
        var r = await RoundAsync("57", new DateTimeOffset(2026, 11, 21, 12, 0, 0, TimeSpan.Zero));
        var (red, black) = (r.Teams[0], r.Teams[1]);
        var close = await r.Admin.PostAsJsonAsync($"/api/matches/{r.MatchId}/result/round", Sheet(r, red.Line[0], black.Keeper));
        Assert.Equal(HttpStatusCode.OK, close.StatusCode);
        var round = await Json(close);
        Assert.Equal(new[] { red.Line[0] }, round.GetProperty("bestPlayerProfileIds").EnumerateArray().Select(x => x.GetGuid()).ToArray());
        Assert.Equal(new[] { black.Keeper }, round.GetProperty("bestGoalkeeperProfileIds").EnumerateArray().Select(x => x.GetGuid()).ToArray());
        Assert.Equal(new[] { r.Names[red.Line[0]] }, round.GetProperty("bestPlayerNames").EnumerateArray().Select(x => x.GetString()).ToArray());
        Assert.Equal(new[] { r.Names[black.Keeper] }, round.GetProperty("bestGoalkeeperNames").EnumerateArray().Select(x => x.GetString()).ToArray());

        // Lista vazia informada vence o escalar legado: remove todos os prêmios.
        var correct = await r.Admin.PutAsJsonAsync($"/api/matches/{r.MatchId}/result/round",
            Sheet(r, bestPlayer: red.Line[0], bestKeeper: black.Keeper, reason: "Retirar prêmios do dia",
                bestPlayers: [], bestKeepers: []));
        Assert.Equal(HttpStatusCode.OK, correct.StatusCode);
        var updated = await Json(correct);
        Assert.Empty(updated.GetProperty("bestPlayerProfileIds").EnumerateArray());
        Assert.Empty(updated.GetProperty("bestGoalkeeperProfileIds").EnumerateArray());
        Assert.Empty(updated.GetProperty("bestPlayerNames").EnumerateArray());
        Assert.Empty(updated.GetProperty("bestGoalkeeperNames").EnumerateArray());
        Assert.Equal(JsonValueKind.Null, updated.GetProperty("bestPlayerProfileId").ValueKind);
        Assert.Equal(JsonValueKind.Null, updated.GetProperty("bestPlayerName").ValueKind);
        Assert.Equal(JsonValueKind.Null, updated.GetProperty("bestGoalkeeperProfileId").ValueKind);
        Assert.Equal(JsonValueKind.Null, updated.GetProperty("bestGoalkeeperName").ValueKind);

        var season = await Season(r.Player, r.GroupId, 2026, 11);
        var seasonPlayers = season.GetProperty("players").EnumerateArray().ToDictionary(p => p.GetProperty("playerProfileId").GetGuid());
        Assert.Equal(0, seasonPlayers[red.Line[0]].GetProperty("bestPlayer").GetInt32());
        Assert.Equal(0, seasonPlayers[black.Keeper].GetProperty("bestGoalkeeper").GetInt32());
        var ranks = await Json(await r.Player.GetAsync($"/api/groups/{r.GroupId}/rankings?sortBy=motm"));
        Assert.Equal(0, ranks.EnumerateArray().Sum(x => x.GetProperty("manOfTheMatch").GetInt32()));
        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            Assert.Empty(await db.PlayerAwards.AsNoTracking().Where(a => a.MatchId == r.MatchId).ToListAsync());
        }
    }

    [Fact]
    public async Task Old_sheet_json_with_scalar_awards_is_read_with_list_compatibility()
    {
        var r = await RoundAsync("58", new DateTimeOffset(2026, 11, 22, 12, 0, 0, TimeSpan.Zero));
        var (red, black) = (r.Teams[0], r.Teams[1]);
        var bestPlayer = red.Line[0];
        var bestKeeper = black.Keeper;

        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var match = await db.Matches.FirstAsync(m => m.Id == r.MatchId);
            var draw = await db.TeamDraws.Include(d => d.Teams).ThenInclude(t => t.Members)
                .FirstAsync(d => d.MatchId == r.MatchId);
            var participants = draw.Teams.SelectMany(t => t.Members.Select(m => new
            {
                playerProfileId = m.PlayerProfileId,
                teamId = t.Id,
                present = true,
                playedGoalkeeper = m.Role == TeamRole.Goalkeeper
            })).ToList();
            var oldJson = JsonSerializer.Serialize(new
            {
                participants,
                games = new[] { new { order = 1, homeTeamId = red.Id, awayTeamId = black.Id, homeScore = 1, awayScore = 0 } },
                goals = new[] { new { gameOrder = 1, playerProfileId = red.Line[0], ownGoal = false } },
                bestPlayerId = bestPlayer,
                bestGoalkeeperId = bestKeeper,
                notes = "súmula antiga",
                rulesVersion = 2
            });
            db.MatchResultRevisions.Add(new MatchResultRevision
            {
                Id = Guid.NewGuid(),
                MatchId = r.MatchId,
                Revision = 1,
                IsCurrent = true,
                SheetJson = oldJson,
                CreatedByUserId = Guid.NewGuid()
            });
            match.Status = MatchStatus.Completed;
            await db.SaveChangesAsync();
        }

        var round = await Json(await r.Player.GetAsync($"/api/matches/{r.MatchId}/result/round"));
        Assert.Equal(bestPlayer, round.GetProperty("bestPlayerProfileId").GetGuid());
        Assert.Equal(new[] { bestPlayer }, round.GetProperty("bestPlayerProfileIds").EnumerateArray().Select(x => x.GetGuid()).ToArray());
        Assert.Equal(r.Names[bestPlayer], round.GetProperty("bestPlayerName").GetString());
        Assert.Equal(new[] { r.Names[bestPlayer] }, round.GetProperty("bestPlayerNames").EnumerateArray().Select(x => x.GetString()).ToArray());
        Assert.Equal(bestKeeper, round.GetProperty("bestGoalkeeperProfileId").GetGuid());
        Assert.Equal(new[] { bestKeeper }, round.GetProperty("bestGoalkeeperProfileIds").EnumerateArray().Select(x => x.GetGuid()).ToArray());
        Assert.Equal(r.Names[bestKeeper], round.GetProperty("bestGoalkeeperName").GetString());
        Assert.Equal(new[] { r.Names[bestKeeper] }, round.GetProperty("bestGoalkeeperNames").EnumerateArray().Select(x => x.GetString()).ToArray());
    }

    [Fact]
    public async Task Season_color_ranking_counts_four_colors_and_preserves_legacy_vermilion_mapping()
    {
        var legacy = await RoundAsync("59", new DateTimeOffset(2026, 11, 10, 12, 0, 0, TimeSpan.Zero));
        var (red, black, green) = (legacy.Teams[0], legacy.Teams[1], legacy.Teams[2]);
        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var team = await db.MatchTeams.FirstAsync(t => t.Id == red.Id);
            team.Name = "Vermelho";
            await db.SaveChangesAsync();
        }

        // Todos vencem um jogo e perdem outro: empate total => as três cores são vencedoras da rodada.
        var legacySheet = new
        {
            presence = Array.Empty<object>(),
            games = new[]
            {
                new { homeTeamId = red.Id, awayTeamId = black.Id, homeScore = 1, awayScore = 0 },
                new { homeTeamId = black.Id, awayTeamId = green.Id, homeScore = 1, awayScore = 0 },
                new { homeTeamId = green.Id, awayTeamId = red.Id, homeScore = 1, awayScore = 0 }
            },
            goals = new[]
            {
                new { game = 1, playerProfileId = red.Line[0], ownGoal = false },
                new { game = 2, playerProfileId = black.Line[0], ownGoal = false },
                new { game = 3, playerProfileId = green.Line[0], ownGoal = false }
            },
            bestPlayerProfileId = (Guid?)null,
            bestGoalkeeperProfileId = (Guid?)null,
            notes = (string?)null,
            reason = (string?)null
        };
        Assert.Equal(HttpStatusCode.OK, (await legacy.Admin.PostAsJsonAsync($"/api/matches/{legacy.MatchId}/result/round", legacySheet)).StatusCode);

        var modern = await RoundAsync("60", new DateTimeOffset(2026, 11, 11, 12, 0, 0, TimeSpan.Zero));
        var (t0, t1, t2) = (modern.Teams[0], modern.Teams[1], modern.Teams[2]);
        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var teams = await db.MatchTeams.Where(t => t.Id == t0.Id || t.Id == t1.Id || t.Id == t2.Id).ToListAsync();
            var e0 = teams.Single(t => t.Id == t0.Id);
            e0.Name = "Time 1"; e0.Color = "Vermelho";
            var e1 = teams.Single(t => t.Id == t1.Id);
            e1.Name = "Vermelho"; e1.Color = "Preto"; // cor literal nova vence o nome legado
            var e2 = teams.Single(t => t.Id == t2.Id);
            e2.Name = "Time 3"; e2.Color = "Laranja";
            await db.SaveChangesAsync();
        }

        var modernSheet = new
        {
            presence = Array.Empty<object>(),
            games = new[]
            {
                new { homeTeamId = t0.Id, awayTeamId = t1.Id, homeScore = 1, awayScore = 0 },
                new { homeTeamId = t1.Id, awayTeamId = t2.Id, homeScore = 1, awayScore = 0 },
                new { homeTeamId = t2.Id, awayTeamId = t0.Id, homeScore = 1, awayScore = 0 }
            },
            goals = new[]
            {
                new { game = 1, playerProfileId = t0.Line[0], ownGoal = false },
                new { game = 2, playerProfileId = t1.Line[0], ownGoal = false },
                new { game = 3, playerProfileId = t2.Line[0], ownGoal = false }
            },
            bestPlayerProfileId = (Guid?)null,
            bestGoalkeeperProfileId = (Guid?)null,
            notes = (string?)null,
            reason = (string?)null
        };
        Assert.Equal(HttpStatusCode.OK, (await modern.Admin.PostAsJsonAsync($"/api/matches/{modern.MatchId}/result/round", modernSheet)).StatusCode);

        var season = await Season(legacy.Player, legacy.GroupId, 2026, 11);
        var colors = season.GetProperty("colors").EnumerateArray()
            .ToDictionary(c => c.GetProperty("color").GetString()!, c => c.GetProperty("roundsWon").GetInt32());
        Assert.Equal(4, colors.Count);
        Assert.Equal(1, colors["Vermelho"]); // nova cor literal independente do legado "Vermelho" -> "Laranja"
        Assert.Equal(1, colors["Verde"]);
        Assert.Equal(2, colors["Laranja"]); // legado "Vermelho" + nova cor literal "Laranja"
        Assert.Equal(2, colors["Preto"]);   // legado "Preto" + nova cor literal que sobrescreve nome legado
    }

    [Fact]
    public async Task Legacy_closed_match_stays_readable_without_colors_or_goals()
    {
        var admin = NewClient();
        var login = await TestAuth.LoginAsync(admin, AdminPhone);
        var groupId = (await Json(login)).GetProperty("memberships")[0].GetProperty("groupId").GetGuid();
        var create = await admin.PostAsJsonAsync("/api/matches", new
        {
            groupId, title = "Antiga A/B", startsAt = new DateTimeOffset(2026, 8, 10, 13, 0, 0, TimeSpan.Zero), location = "Arena", playerLimit = 10, openRegistrations = true
        });
        var matchId = (await Json(create)).GetProperty("id").GetGuid();
        await admin.PostAsync($"/api/matches/{matchId}/join", null);
        await admin.PostAsJsonAsync($"/api/matches/{matchId}/transition", new { status = "RegistrationClosed" });
        var me = await Json(await admin.GetAsync("/api/auth/me"));
        var adminProfile = me.GetProperty("playerProfileId").GetGuid();

        // Sem sorteio de três cores: o fechamento antigo continua aceito.
        var legacy = await admin.PostAsJsonAsync($"/api/matches/{matchId}/result/close", new
        {
            homeScore = 3, awayScore = 2, manOfTheMatchPlayerProfileId = adminProfile,
            presence = new[] { new { playerProfileId = adminProfile, present = true } }, ratings = Array.Empty<object>()
        });
        Assert.Equal(HttpStatusCode.OK, legacy.StatusCode);

        var round = await Json(await admin.GetAsync($"/api/matches/{matchId}/result/round"));
        Assert.True(round.GetProperty("isLegacy").GetBoolean());
        Assert.Equal(3, round.GetProperty("legacyHomeScore").GetInt32());
        Assert.Empty(round.GetProperty("teams").EnumerateArray());
        Assert.Empty(round.GetProperty("games").EnumerateArray());
        Assert.Equal(adminProfile, round.GetProperty("bestPlayerProfileId").GetGuid());

        var correction = await admin.PutAsJsonAsync($"/api/matches/{matchId}/result/round", new
        {
            games = Array.Empty<object>(), goals = Array.Empty<object>(), presence = Array.Empty<object>(), reason = "Tentativa em rodada antiga"
        });
        Assert.Equal(HttpStatusCode.BadRequest, correction.StatusCode);

        var season = await Season(admin, groupId, 2026, 8);
        var r0 = season.GetProperty("rounds")[0];
        Assert.True(r0.GetProperty("isLegacy").GetBoolean());
        Assert.Empty(season.GetProperty("monthScorers").EnumerateArray());
        var adminRow = season.GetProperty("players").EnumerateArray().Single(p => p.GetProperty("playerProfileId").GetGuid() == adminProfile);
        Assert.Equal(1, adminRow.GetProperty("roundsPlayed").GetInt32());
        Assert.Equal(1, adminRow.GetProperty("bestPlayer").GetInt32());
        Assert.Equal(0, adminRow.GetProperty("goals").GetInt32());
    }
}
