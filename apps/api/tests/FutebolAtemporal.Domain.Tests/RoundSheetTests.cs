using System.Text.Json;
using System.Text.Json.Serialization;
using FutebolAtemporal.Domain.Exceptions;
using FutebolAtemporal.Domain.Services;

namespace FutebolAtemporal.Domain.Tests;

public class RoundSheetTests
{
    private static readonly Guid Red = Guid.Parse("00000000-0000-0000-0000-0000000000a1");
    private static readonly Guid Black = Guid.Parse("00000000-0000-0000-0000-0000000000a2");
    private static readonly Guid Green = Guid.Parse("00000000-0000-0000-0000-0000000000a3");
    private static readonly Guid[] Teams = [Red, Black, Green];

    private static Guid P(int i) => new($"00000000-0000-0000-0000-{i:D12}");

    // Laranja: P1 (gol), P2, P3 · Preto: P4 (gol), P5, P6 · Verde: P7, P8, P9 (P9 ausente)
    private static List<RoundParticipant> Lineup() =>
    [
        new(P(1), Red, true, true), new(P(2), Red, true, false), new(P(3), Red, true, false),
        new(P(4), Black, true, true), new(P(5), Black, true, false), new(P(6), Black, true, false),
        new(P(7), Green, true, false), new(P(8), Green, true, false), new(P(9), Green, false, false)
    ];

    private static RoundSheet Sheet(IReadOnlyList<RoundGame> games, IReadOnlyList<RoundGoal> goals, Guid? best = null, Guid? keeper = null)
        => new(Lineup(), games, goals, best, keeper, null);

    [Fact]
    public void Valid_round_derives_standings_and_shared_winner_from_scores()
    {
        // Laranja 2x1 Preto (P2, P3 / P5); Preto 1x0 Verde (P6); Verde 1x1 Laranja (gol contra de P2 para o Verde; P3 para o Laranja)
        var sheet = Sheet(
            [new(1, Red, Black, 2, 1), new(2, Black, Green, 1, 0), new(3, Green, Red, 1, 1)],
            [new(1, P(2), false), new(1, P(3), false), new(1, P(5), false),
             new(2, P(6), false),
             new(3, P(2), true), new(3, P(3), false)],
            best: P(3), keeper: P(4));

        RoundRules.Validate(sheet, Teams);
        var st = RoundRules.Standings(sheet, Teams).ToDictionary(s => s.TeamId);

        Assert.Equal((1, 1, 0, 4), (st[Red].Wins, st[Red].Draws, st[Red].Losses, st[Red].Points));
        Assert.Equal((1, 0, 1, 3), (st[Black].Wins, st[Black].Draws, st[Black].Losses, st[Black].Points));
        Assert.Equal((0, 1, 1, 1), (st[Green].Wins, st[Green].Draws, st[Green].Losses, st[Green].Points));
        Assert.True(st[Red].IsRoundWinner);
        Assert.False(st[Black].IsRoundWinner);

        var lines = RoundRules.PlayerLines(sheet, Teams).ToDictionary(l => l.PlayerProfileId);
        Assert.Equal(1, lines[P(2)].Goals);      // o gol contra não conta
        Assert.Equal(1, lines[P(2)].OwnGoals);
        Assert.Equal(2, lines[P(3)].Goals);
        Assert.True(lines[P(3)].BestPlayer);
        Assert.True(lines[P(4)].BestGoalkeeper);
        Assert.Equal(1, lines[P(1)].GamesWon);
        Assert.True(lines[P(1)].RoundWon);
        Assert.Equal(0, lines[P(9)].GamesWon); // ausente não soma vitória
    }

    [Fact]
    public void Tie_on_points_goal_difference_and_goals_shares_the_round()
    {
        var sheet = Sheet([new(1, Red, Black, 1, 1)], [new(1, P(2), false), new(1, P(5), false)]);
        var st = RoundRules.Standings(sheet, Teams).ToDictionary(s => s.TeamId);
        Assert.True(st[Red].IsRoundWinner);
        Assert.True(st[Black].IsRoundWinner);
        Assert.False(st[Green].IsRoundWinner); // não jogou
    }

    [Theory]
    [InlineData("placar")]
    [InlineData("ausente")]
    [InlineData("fora-do-jogo")]
    [InlineData("sem-autores")]
    [InlineData("mesma-cor")]
    [InlineData("goleiro-sem-gol")]
    [InlineData("melhor-ausente")]
    [InlineData("ordem")]
    public void Invalid_sheets_are_refused_with_reason(string kind)
    {
        RoundSheet sheet = kind switch
        {
            "placar" => Sheet([new(1, Red, Black, 2, 0)], [new(1, P(2), false)]),
            "ausente" => Sheet([new(1, Green, Red, 1, 0)], [new(1, P(9), false)]),
            "fora-do-jogo" => Sheet([new(1, Red, Black, 1, 0)], [new(1, P(7), false)]),
            "sem-autores" => Sheet([new(1, Red, Black, 1, 0)], []),
            "mesma-cor" => Sheet([new(1, Red, Red, 0, 0)], []),
            "goleiro-sem-gol" => Sheet([new(1, Red, Black, 0, 0)], [], keeper: P(2)),
            "melhor-ausente" => Sheet([new(1, Red, Black, 0, 0)], [], best: P(9)),
            _ => Sheet([new(2, Red, Black, 0, 0)], [])
        };
        var ex = Assert.Throws<DomainException>(() => RoundRules.Validate(sheet, Teams));
        Assert.False(string.IsNullOrWhiteSpace(ex.Message));
    }

    [Fact]
    public void Own_goal_closes_the_opponent_side()
    {
        // Laranja 0x1 Preto, gol contra de P1 (Laranja)
        var sheet = Sheet([new(1, Red, Black, 0, 1)], [new(1, P(1), true)]);
        RoundRules.Validate(sheet, Teams);
        Assert.True(RoundRules.Standings(sheet, Teams).Single(s => s.TeamId == Black).IsRoundWinner);
    }

    [Fact]
    public void Reason_is_required_for_corrections()
    {
        Assert.Throws<DomainException>(() => RoundRules.EnsureReason(null));
        Assert.Throws<DomainException>(() => RoundRules.EnsureReason("  ok "));
        RoundRules.EnsureReason("Placar do 2º jogo lançado invertido");
    }

    [Fact]
    public void Scorer_table_shares_positions_and_leadership_on_ties()
    {
        var rows = ScorerTable.Rank([(P(1), 3), (P(2), 2), (P(3), 1), (P(2), 1), (P(4), 0), (P(5), 2)]);
        Assert.Equal([P(1), P(2), P(5), P(3)], rows.Select(r => r.PlayerProfileId).ToList());
        var byId = rows.ToDictionary(r => r.PlayerProfileId);
        Assert.Equal(1, byId[P(1)].Position);
        Assert.Equal(1, byId[P(2)].Position); // 3 gols somados, divide a liderança
        Assert.True(byId[P(1)].IsLeader);
        Assert.True(byId[P(2)].IsLeader);
        Assert.Equal(3, byId[P(5)].Position);
        Assert.Equal(4, byId[P(3)].Position);
        Assert.DoesNotContain(rows, r => r.PlayerProfileId == P(4));
        Assert.Empty(ScorerTable.Rank([]));
    }

    [Fact]
    public void V2_option_a_counts_penalty_wins_breaks_ties_by_regular_wins_and_tracks_penalty_saves()
    {
        // Jogo 1: Laranja 1x1 Preto (Laranja vence nos pênaltis; P1 defende 2 pênaltis)
        // Jogo 2: Preto 2x0 Verde (Preto vence no tempo normal)
        // Ambos ficam com 1 vitória; Preto ganha no desempate de vitórias no tempo normal (1 vs 0).
        var sheet = new RoundSheet(
            Lineup(),
            [
                new(1, Red, Black, 1, 1, Guid.NewGuid(), Domain.Enums.RoundGameStatus.Finished, Red, [new(P(1), 2)]),
                new(2, Black, Green, 2, 0, Guid.NewGuid(), Domain.Enums.RoundGameStatus.Finished, null, [new(P(4), 1)])
            ],
            [new(1, P(2), false), new(1, P(5), false), new(2, P(5), false), new(2, P(6), false)],
            BestPlayerId: P(5),
            BestGoalkeeperId: P(1),
            Notes: null,
            RulesVersion: 2);

        RoundRules.Validate(sheet, Teams);
        var st = RoundRules.Standings(sheet, Teams).ToDictionary(s => s.TeamId);

        Assert.Equal((1, 0, 1, 0, 1), (st[Red].Wins, st[Red].WinsRegular, st[Red].WinsPenalties, st[Red].Draws, st[Red].Points));
        Assert.Equal((1, 1, 0, 0, 1), (st[Black].Wins, st[Black].WinsRegular, st[Black].WinsPenalties, st[Black].Draws, st[Black].Points));
        Assert.True(st[Black].IsRoundWinner);
        Assert.False(st[Red].IsRoundWinner);

        var lines = RoundRules.PlayerLines(sheet, Teams).ToDictionary(l => l.PlayerProfileId);
        Assert.Equal(1, lines[P(1)].GamesWon);
        Assert.Equal(1, lines[P(1)].GamesWonOnPenalties);
        Assert.Equal(2, lines[P(1)].PenaltySaves);
        Assert.Equal(1, lines[P(4)].PenaltySaves);
        Assert.Equal(0, lines[P(4)].GamesWonOnPenalties);
    }

    [Theory]
    [InlineData("tie-without-winner")]
    [InlineData("win-with-penalty-winner")]
    [InlineData("invalid-penalty-winner-team")]
    [InlineData("save-by-line-player")]
    [InlineData("save-by-other-team-keeper")]
    [InlineData("save-count-out-of-range")]
    public void V2_rejects_invalid_penalty_and_save_rules(string kind)
    {
        RoundGame game = kind switch
        {
            "tie-without-winner" => new(1, Red, Black, 0, 0, Guid.NewGuid(), Domain.Enums.RoundGameStatus.Finished, null),
            "win-with-penalty-winner" => new(1, Red, Black, 1, 0, Guid.NewGuid(), Domain.Enums.RoundGameStatus.Finished, Red),
            "invalid-penalty-winner-team" => new(1, Red, Black, 0, 0, Guid.NewGuid(), Domain.Enums.RoundGameStatus.Finished, Green),
            "save-by-line-player" => new(1, Red, Black, 0, 0, Guid.NewGuid(), Domain.Enums.RoundGameStatus.Finished, Red, [new(P(2), 1)]),
            "save-by-other-team-keeper" => new(1, Red, Green, 0, 0, Guid.NewGuid(), Domain.Enums.RoundGameStatus.Finished, Red, [new(P(4), 1)]),
            _ => new(1, Red, Black, 0, 0, Guid.NewGuid(), Domain.Enums.RoundGameStatus.Finished, Red, [new(P(1), 11)])
        };
        IReadOnlyList<RoundGoal> goals = kind == "win-with-penalty-winner" ? [new(1, P(2), false)] : [];
        var sheet = new RoundSheet(Lineup(), [game], goals, null, null, null, RulesVersion: 2);
        Assert.Throws<DomainException>(() => RoundRules.Validate(sheet, Teams));
    }

    [Fact]
    public void Round_accepts_multiple_award_winners_and_zero_winners()
    {
        var sheet = new RoundSheet(
            Lineup(),
            [new(1, Red, Black, 1, 0), new(2, Black, Green, 1, 0)],
            [new(1, P(2), false), new(2, P(5), false)],
            null, null, null, RulesVersion: 2,
            BestPlayerIds: [P(3), P(5)],
            BestGoalkeeperIds: [P(1), P(4)]);

        RoundRules.Validate(sheet, Teams);
        Assert.Equal([P(3), P(5)], sheet.BestPlayerIds);
        Assert.Equal([P(1), P(4)], sheet.BestGoalkeeperIds);
        Assert.Equal(P(3), sheet.BestPlayerId);
        Assert.Equal(P(1), sheet.BestGoalkeeperId);

        var lines = RoundRules.PlayerLines(sheet, Teams).ToDictionary(l => l.PlayerProfileId);
        Assert.True(lines[P(3)].BestPlayer);
        Assert.True(lines[P(5)].BestPlayer);
        Assert.False(lines[P(2)].BestPlayer);
        Assert.True(lines[P(1)].BestGoalkeeper);
        Assert.True(lines[P(4)].BestGoalkeeper);
        Assert.False(lines[P(5)].BestGoalkeeper);

        var zero = new RoundSheet(
            Lineup(), [new(1, Red, Black, 0, 0)], [], null, null, null,
            BestPlayerIds: [], BestGoalkeeperIds: []);
        RoundRules.Validate(zero, Teams);
        Assert.Empty(zero.BestPlayerIds);
        Assert.Empty(zero.BestGoalkeeperIds);
        Assert.Null(zero.BestPlayerId);
        Assert.Null(zero.BestGoalkeeperId);
        Assert.All(RoundRules.PlayerLines(zero, Teams), l => Assert.False(l.BestPlayer || l.BestGoalkeeper));
    }

    [Fact]
    public void Awards_validation_checks_every_winner_in_lists()
    {
        var absentBestPlayer = new RoundSheet(
            Lineup(), [new(1, Red, Black, 0, 0)], [], null, null, null,
            BestPlayerIds: [P(3), P(9)]);
        Assert.Throws<DomainException>(() => RoundRules.Validate(absentBestPlayer, Teams));

        var linePlayerAsKeeper = new RoundSheet(
            Lineup(), [new(1, Red, Black, 0, 0)], [], null, null, null,
            BestGoalkeeperIds: [P(1), P(2)]);
        Assert.Throws<DomainException>(() => RoundRules.Validate(linePlayerAsKeeper, Teams));
    }

    [Fact]
    public void Old_sheet_json_scalar_awards_are_normalized_to_lists_and_new_json_keeps_legacy_scalars()
    {
        var options = new JsonSerializerOptions(JsonSerializerDefaults.Web);
        options.Converters.Add(new JsonStringEnumConverter());
        var participants = Lineup().Select(p => new
        {
            playerProfileId = p.PlayerProfileId,
            teamId = p.TeamId,
            present = p.Present,
            playedGoalkeeper = p.PlayedGoalkeeper
        }).ToList();
        var oldJson = JsonSerializer.Serialize(new
        {
            participants,
            games = new[] { new { order = 1, homeTeamId = Red, awayTeamId = Black, homeScore = 0, awayScore = 0 } },
            goals = Array.Empty<object>(),
            bestPlayerId = P(3),
            bestGoalkeeperId = P(4),
            notes = "antiga"
        });
        var old = JsonSerializer.Deserialize<RoundSheet>(oldJson, options)!;
        Assert.Equal([P(3)], old.BestPlayerIds);
        Assert.Equal([P(4)], old.BestGoalkeeperIds);
        Assert.Equal(P(3), old.BestPlayerId);
        Assert.Equal(P(4), old.BestGoalkeeperId);

        // Lista vazia lida de JSON antigo/inconsistente com escalar preenchido também normaliza para [escalar].
        var oldWithEmptyList = JsonSerializer.Serialize(new
        {
            participants,
            games = new[] { new { order = 1, homeTeamId = Red, awayTeamId = Black, homeScore = 0, awayScore = 0 } },
            goals = Array.Empty<object>(),
            bestPlayerId = P(3),
            bestGoalkeeperId = P(4),
            bestPlayerIds = Array.Empty<Guid>(),
            bestGoalkeeperIds = Array.Empty<Guid>()
        });
        var normalized = JsonSerializer.Deserialize<RoundSheet>(oldWithEmptyList, options)!;
        Assert.Equal([P(3)], normalized.BestPlayerIds);
        Assert.Equal([P(4)], normalized.BestGoalkeeperIds);

        var fresh = new RoundSheet(
            Lineup(), [new(1, Red, Black, 0, 0)], [], null, null, null,
            BestPlayerIds: [P(3), P(5)], BestGoalkeeperIds: [P(1), P(4)]);
        var json = JsonSerializer.Serialize(fresh, options);
        using var doc = JsonDocument.Parse(json);
        Assert.Equal(P(3).ToString(), doc.RootElement.GetProperty("bestPlayerId").GetString());
        Assert.Equal(2, doc.RootElement.GetProperty("bestPlayerIds").GetArrayLength());
        Assert.Equal(P(1).ToString(), doc.RootElement.GetProperty("bestGoalkeeperId").GetString());
        Assert.Equal(2, doc.RootElement.GetProperty("bestGoalkeeperIds").GetArrayLength());

        var roundtrip = JsonSerializer.Deserialize<RoundSheet>(json, options)!;
        Assert.Equal([P(3), P(5)], roundtrip.BestPlayerIds);
        Assert.Equal([P(1), P(4)], roundtrip.BestGoalkeeperIds);
        Assert.Equal(P(3), roundtrip.BestPlayerId);
        Assert.Equal(P(1), roundtrip.BestGoalkeeperId);
    }

    [Fact]
    public void With_scalar_award_replaces_list_unless_it_matches_first_and_json_list_before_scalar_keeps_full_list()
    {
        var sheet = new RoundSheet(
            Lineup(), [new(1, Red, Black, 0, 0)], [], null, null, null,
            BestPlayerIds: [P(3), P(5)], BestGoalkeeperIds: [P(1), P(4)]);

        var changed = sheet with { BestPlayerId = P(5), BestGoalkeeperId = P(4) };
        Assert.Equal([P(5)], changed.BestPlayerIds);
        Assert.Equal(P(5), changed.BestPlayerId);
        Assert.Equal([P(4)], changed.BestGoalkeeperIds);
        Assert.Equal(P(4), changed.BestGoalkeeperId);

        var sameFirst = sheet with { BestPlayerId = P(3), BestGoalkeeperId = P(1) };
        Assert.Equal([P(3), P(5)], sameFirst.BestPlayerIds);
        Assert.Equal([P(1), P(4)], sameFirst.BestGoalkeeperIds);

        var cleared = sheet with { BestPlayerId = null, BestGoalkeeperId = null };
        Assert.Empty(cleared.BestPlayerIds);
        Assert.Empty(cleared.BestGoalkeeperIds);
        Assert.Null(cleared.BestPlayerId);
        Assert.Null(cleared.BestGoalkeeperId);

        var options = new JsonSerializerOptions(JsonSerializerDefaults.Web);
        options.Converters.Add(new JsonStringEnumConverter());
        var participants = Lineup().Select(p => new
        {
            playerProfileId = p.PlayerProfileId,
            teamId = p.TeamId,
            present = p.Present,
            playedGoalkeeper = p.PlayedGoalkeeper
        }).ToList();
        var json = JsonSerializer.Serialize(new
        {
            participants,
            games = new[] { new { order = 1, homeTeamId = Red, awayTeamId = Black, homeScore = 0, awayScore = 0 } },
            goals = Array.Empty<object>(),
            bestPlayerIds = new[] { P(3), P(5) },
            bestGoalkeeperIds = new[] { P(1), P(4) },
            bestPlayerId = P(3),
            bestGoalkeeperId = P(1)
        });
        var parsed = JsonSerializer.Deserialize<RoundSheet>(json, options)!;
        Assert.Equal([P(3), P(5)], parsed.BestPlayerIds);
        Assert.Equal(P(3), parsed.BestPlayerId);
        Assert.Equal([P(1), P(4)], parsed.BestGoalkeeperIds);
        Assert.Equal(P(1), parsed.BestGoalkeeperId);
    }

    [Fact]
    public void Suggest_next_matchup_applies_winner_stays_rule_for_three_and_two_teams()
    {
        var empty = new RoundSheet(Lineup(), [], [], null, null, null, RulesVersion: 2);
        Assert.Equal((Red, Black), RoundRules.SuggestNextMatchup(empty, Teams));

        var afterPenWin = new RoundSheet(
            Lineup(),
            [new(1, Red, Black, 1, 1, Guid.NewGuid(), Domain.Enums.RoundGameStatus.Finished, Black)],
            [new(1, P(2), false), new(1, P(5), false)],
            null, null, null, RulesVersion: 2);
        Assert.Equal((Black, Green), RoundRules.SuggestNextMatchup(afterPenWin, Teams));

        // Com 2 times, repete os 2 times com o vencedor como mandante.
        Assert.Equal((Black, Red), RoundRules.SuggestNextMatchup(afterPenWin, [Red, Black]));
    }
}
