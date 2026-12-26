using FutebolAtemporal.Domain.Entities;
using FutebolAtemporal.Domain.Enums;
using FutebolAtemporal.Domain.Exceptions;
using FutebolAtemporal.Domain.Services;

namespace FutebolAtemporal.Domain.Tests;

public class ThreeColorDrawTests
{
    private static Guid Id(int i) => new($"00000000-0000-0000-0000-{i:D12}");

    private static List<DrawCandidate> Roster(int count, int keepers = 0, Func<int, decimal>? line = null, Func<int, decimal?>? gk = null)
        => Enumerable.Range(1, count).Select(i => new DrawCandidate(
            Id(i), $"J{i:D2}", line?.Invoke(i) ?? (i % 10), i <= keepers, i <= keepers ? gk?.Invoke(i) ?? 7m : null,
            i <= keepers ? TeamRole.Goalkeeper : TeamRole.Line)).ToList();

    private static string Fingerprint(ThreeColorDrawResult r)
        => string.Join(" / ", r.Teams.Select(t => t.Color + ":" + string.Join(",", t.Members.Select(m => $"{m.PlayerProfileId.ToString()[^2..]}{(m.Role == TeamRole.Goalkeeper ? "G" : "")}"))));

    [Fact]
    public void Always_three_named_colors_with_everyone_once()
    {
        var roster = Roster(15, keepers: 3);
        var r = ThreeColorDraw.Draw(roster, "abc");

        Assert.Equal(["Laranja", "Preto", "Verde"], r.Teams.Select(t => t.Color));
        Assert.Equal([0, 1, 2], r.Teams.Select(t => t.SortOrder));
        var ids = r.Teams.SelectMany(t => t.Members).Select(m => m.PlayerProfileId).ToList();
        Assert.Equal(15, ids.Count);
        Assert.Equal(15, ids.Distinct().Count());
        Assert.Equal(ThreeColorDraw.AlgorithmVersion, r.AlgorithmVersion);
    }

    [Theory]
    [InlineData(13, 0)]
    [InlineData(14, 1)]
    [InlineData(15, 2)]
    [InlineData(16, 3)]
    [InlineData(17, 5)]
    [InlineData(10, 2)]
    public void Sizes_differ_by_at_most_one_in_total_and_in_line(int count, int keepers)
    {
        var r = ThreeColorDraw.Draw(Roster(count, keepers), "sizes");
        Assert.True(r.Balance.TotalCountSpread <= 1, Fingerprint(r));
        Assert.True(r.Balance.LineCountSpread <= 1, Fingerprint(r));
        Assert.All(r.Teams, t => Assert.True(t.Members.Count(m => m.Role == TeamRole.Goalkeeper) <= 1));
        Assert.Empty(r.Balance.Blockers);
    }

    [Theory]
    [InlineData(0, 0, 3)]
    [InlineData(1, 1, 2)]
    [InlineData(2, 2, 1)]
    [InlineData(3, 3, 0)]
    [InlineData(5, 3, 0)]
    public void Goalkeepers_one_per_team_and_deficit_is_flagged(int apt, int expectedKeepers, int teamsWithout)
    {
        var r = ThreeColorDraw.Draw(Roster(15, apt), "gk");

        Assert.Equal(expectedKeepers, r.Balance.GoalkeepersAssigned);
        Assert.Equal(teamsWithout, r.Balance.Warnings.Count(w => w.Contains("sem goleiro apto")));
        if (apt > 3)
        {
            var aptOnLine = r.Teams.SelectMany(t => t.Members).Count(m => m.Role == TeamRole.Line && m.CanPlayGoalkeeper);
            Assert.Equal(apt - 3, aptOnLine);
            Assert.Contains(r.Balance.Warnings, w => w.StartsWith("Aptos ao gol jogando na linha"));
        }
    }

    [Fact]
    public void Draw_candidate_registered_slot_defaults_to_line()
    {
        var candidate = new DrawCandidate(Id(1), "J1", 5m, true, 8m);
        Assert.Equal(TeamRole.Line, candidate.RegisteredSlot);
    }

    [Fact]
    public void Draw_without_registered_goalkeepers_never_falls_back_to_apt_line_players()
    {
        var roster = Enumerable.Range(1, 15).Select(i => new DrawCandidate(
            Id(i), $"J{i:D2}", i % 10, i <= 3, i <= 3 ? 8m : null, TeamRole.Line)).ToList();

        var r = ThreeColorDraw.Draw(roster, "no-fallback");

        Assert.Equal(0, r.Balance.GoalkeepersAssigned);
        Assert.All(r.Teams, t => Assert.DoesNotContain(t.Members, m => m.Role == TeamRole.Goalkeeper));
        foreach (var color in new[] { "Laranja", "Preto", "Verde" })
            Assert.Contains($"{color} sem goleiro apto", r.Balance.Warnings);
        Assert.Empty(r.Balance.Blockers);
    }

    [Theory]
    [InlineData(1)]
    [InlineData(2)]
    public void Draw_with_fewer_than_three_registered_goalkeepers_warns_the_remaining_teams(int registeredKeepers)
    {
        var r = ThreeColorDraw.Draw(Roster(15, keepers: registeredKeepers), $"gk-{registeredKeepers}");

        Assert.Equal(registeredKeepers, r.Balance.GoalkeepersAssigned);
        Assert.Equal(3 - registeredKeepers, r.Balance.Warnings.Count(w => w.EndsWith("sem goleiro apto")));
        Assert.Equal(3 - registeredKeepers, r.Teams.Count(t => t.Members.All(m => m.Role != TeamRole.Goalkeeper)));
    }

    [Fact]
    public void Draw_with_more_than_three_registered_goalkeepers_balances_starters_and_puts_excess_on_line()
    {
        var roster = new List<DrawCandidate>
        {
            new(Id(1), "Gol9", 1m, true, 9m, TeamRole.Goalkeeper),
            new(Id(2), "Gol8A", 1m, true, 8m, TeamRole.Goalkeeper),
            new(Id(3), "Gol8B", 1m, true, 8m, TeamRole.Goalkeeper),
            new(Id(4), "Gol1", 6m, true, 1m, TeamRole.Goalkeeper),
            new(Id(5), "Gol0", 6m, true, 0m, TeamRole.Goalkeeper), // com 4 goleiros haveria rodízio
        };
        for (var i = 6; i <= 17; i++)
            roster.Add(new DrawCandidate(Id(i), $"Linha{i}", 5m, false, null));

        var r = ThreeColorDraw.Draw(roster, "five-keepers");

        Assert.Equal(3, r.Balance.GoalkeepersAssigned);
        Assert.Equal([8m, 8m, 9m], r.Teams
            .Select(t => t.Members.Single(m => m.Role == TeamRole.Goalkeeper).GoalkeeperRating)
            .OrderBy(x => x)
            .ToList());
        var excess = r.Teams.SelectMany(t => t.Members).Single(m => m.PlayerProfileId == Id(4));
        Assert.Equal(TeamRole.Line, excess.Role);
        Assert.Equal(6m, excess.LineRating);
        Assert.Equal(1m, excess.GoalkeeperRating);
        Assert.Equal(14, r.Balance.Teams.Sum(t => t.LineCount));
        Assert.Contains(r.Balance.Warnings, w => w.Contains("Gol1"));
    }

    [Fact]
    public void Exactly_four_goalkeepers_stay_out_of_the_three_teams()
    {
        var r = ThreeColorDraw.Draw(Roster(25, keepers: 4), "rodizio");

        Assert.Equal([Id(1), Id(2), Id(3), Id(4)], r.RotatingGoalkeepers.Select(k => k.PlayerProfileId).Order().ToList());
        Assert.All(r.Teams, t =>
        {
            Assert.Equal(7, t.Members.Count);
            Assert.All(t.Members, m => Assert.Equal(TeamRole.Line, m.Role));
        });
        Assert.DoesNotContain(r.Teams.SelectMany(t => t.Members), m => r.RotatingGoalkeepers.Any(k => k.PlayerProfileId == m.PlayerProfileId));
        Assert.DoesNotContain(r.Balance.Warnings, w => w.Contains("sem goleiro"));
        Assert.Empty(r.Balance.Blockers);
        Assert.Equal(ThreeColorDraw.RotationAlgorithmVersion, r.AlgorithmVersion);
        Assert.Equal(Fingerprint(r), Fingerprint(ThreeColorDraw.Draw(Roster(25, keepers: 4), "rodizio")));
    }

    [Theory]
    [InlineData(15, 3)]
    [InlineData(17, 5)]
    [InlineData(6, 4)] // sobrariam só 2 na linha para 3 times
    public void Other_goalkeeper_counts_keep_them_in_the_teams(int count, int keepers)
    {
        var r = ThreeColorDraw.Draw(Roster(count, keepers), "sem-rodizio");
        Assert.Empty(r.RotatingGoalkeepers);
        Assert.Equal(count, r.Teams.Sum(t => t.Members.Count));
        Assert.Equal(ThreeColorDraw.AlgorithmVersion, r.AlgorithmVersion);
    }

    [Fact]
    public void Strong_goalkeeper_never_compensates_weak_line()
    {
        // Linha: seis fortes (9) e seis fracos (1). Goleiros: um 10 e dois 0.
        // Se o goleiro entrasse na conta, um time com goleiro 10 poderia receber mais linha fraca.
        var roster = new List<DrawCandidate>();
        for (var i = 1; i <= 6; i++) roster.Add(new(Id(i), $"Forte{i}", 9m, false, null));
        for (var i = 7; i <= 12; i++) roster.Add(new(Id(i), $"Fraco{i}", 1m, false, null));
        roster.Add(new(Id(13), "Paredão", 1m, true, 10m, TeamRole.Goalkeeper));
        roster.Add(new(Id(14), "GolA", 1m, true, 0m, TeamRole.Goalkeeper));
        roster.Add(new(Id(15), "GolB", 1m, true, 0m, TeamRole.Goalkeeper));

        foreach (var seed in new[] { "a", "b", "c", "d", "e" })
        {
            var r = ThreeColorDraw.Draw(roster, seed);
            // Cada time: 4 de linha com 2 fortes e 2 fracos -> médias iguais (5,0) apesar dos goleiros desiguais.
            Assert.All(r.Balance.Teams, t =>
            {
                Assert.Equal(4, t.LineCount);
                Assert.Equal(20m, t.LineSum);
            });
            Assert.Equal(0m, r.Balance.LineAverageSpread);
            Assert.Equal(10m, r.Balance.GoalkeeperSpread);
        }
    }

    [Fact]
    public void Goalkeeper_choice_is_filtered_after_line_balance()
    {
        // 5 aptos: notas de gol 9, 8, 8, 1 e 1. Com linha equilibrável, o trio escolhido deve ser o de menor amplitude (9,8,8).
        var roster = Roster(17, keepers: 5, line: _ => 5m, gk: i => i switch { 1 => 9m, 2 => 8m, 3 => 8m, _ => 1m });
        var r = ThreeColorDraw.Draw(roster, "gk-filter");
        var keepers = r.Teams.Select(t => t.Members.Single(m => m.Role == TeamRole.Goalkeeper).GoalkeeperRating).OrderBy(x => x).ToList();
        Assert.Equal([8m, 8m, 9m], keepers);
        Assert.Equal(0m, r.Balance.LineAverageSpread);
    }

    [Fact]
    public void Same_input_and_seed_reproduce_even_with_shuffled_input()
    {
        var roster = Roster(15, keepers: 3, line: i => (i * 7 % 11) / 1.1m);
        var a = ThreeColorDraw.Draw(roster, "semente-1");
        var b = ThreeColorDraw.Draw(roster.AsEnumerable().Reverse().ToList(), "semente-1");
        Assert.Equal(Fingerprint(a), Fingerprint(b));
        Assert.Equal("semente-1", a.Seed);
    }

    [Fact]
    public void Different_seeds_vary_among_balanced_candidates()
    {
        var roster = Roster(15, keepers: 3, line: _ => 6m, gk: _ => 7m);
        var fingerprints = Enumerable.Range(0, 12).Select(i => Fingerprint(ThreeColorDraw.Draw(roster, $"s{i}"))).Distinct().Count();
        Assert.True(fingerprints >= 5, $"apenas {fingerprints} variações");

        var colorsForPlayer1 = Enumerable.Range(0, 12)
            .Select(i => ThreeColorDraw.Draw(roster, $"s{i}").Teams.First(t => t.Members.Any(m => m.PlayerProfileId == Id(1))).Color)
            .Distinct().Count();
        Assert.True(colorsForPlayer1 >= 2, "a cor atribuída também deve variar");
    }

    [Fact]
    public void Zero_ratings_are_valid_and_missing_goalkeeper_rating_is_flagged()
    {
        var roster = Enumerable.Range(1, 9).Select(i => new DrawCandidate(
            Id(i), $"J{i}", 0m, i <= 3, i is 2 or 3 ? 0m : null,
            i <= 3 ? TeamRole.Goalkeeper : TeamRole.Line)).ToList(); // J1 apto sem nota de goleiro
        var r = ThreeColorDraw.Draw(roster, "zero");
        Assert.Equal(0m, r.Balance.LineAverageSpread);
        Assert.Equal(3, r.Balance.GoalkeepersAssigned);
        Assert.Contains(r.Balance.Warnings, w => w.Contains("sem nota de goleiro"));
        Assert.Equal(0m, r.Balance.GoalkeeperSpread);
    }

    [Fact]
    public void Small_roster_prioritizes_line_players()
    {
        // 5 confirmados, 3 inscritos no gol: 2 vão ao gol e 1 excedente vai para a linha.
        var r = ThreeColorDraw.Draw(Roster(5, keepers: 3), "small");
        Assert.Equal(2, r.Balance.GoalkeepersAssigned);
        Assert.Equal(3, r.Balance.Teams.Sum(t => t.LineCount));
        Assert.All(r.Balance.Teams, t => Assert.Equal(1, t.LineCount));
        var excess = r.Teams.SelectMany(t => t.Members)
            .Single(m => m.GoalkeeperRating.HasValue && m.Role == TeamRole.Line);
        Assert.Equal(TeamRole.Line, excess.Role);
        Assert.Empty(r.Balance.Blockers);
    }

    [Fact]
    public void Fewer_than_three_players_is_refused_with_reason()
    {
        var ex = Assert.Throws<DomainException>(() => ThreeColorDraw.Draw(Roster(2), "x"));
        Assert.Contains("ao menos 3", ex.Message);
    }

    [Fact]
    public void Evaluate_blocks_team_without_line_and_double_keeper()
    {
        var gk1 = new ColorTeamMember(Id(1), "G1", TeamRole.Goalkeeper, 5m, true, 7m);
        var gk2 = new ColorTeamMember(Id(2), "G2", TeamRole.Goalkeeper, 5m, true, 6m);
        var l1 = new ColorTeamMember(Id(3), "L1", TeamRole.Line, 5m, false, null);
        var l2 = new ColorTeamMember(Id(4), "L2", TeamRole.Line, 5m, false, null);
        var balance = ThreeColorDraw.Evaluate([
            new ColorTeam("Laranja", 0, [gk1, gk2, l1]),
            new ColorTeam("Preto", 1, [l2]),
            new ColorTeam("Verde", 2, [])
        ]);
        Assert.Contains(balance.Blockers, b => b.Contains("Verde está sem jogador de linha"));
        Assert.Contains(balance.Blockers, b => b.Contains("mais de um goleiro"));
    }

    [Theory]
    [InlineData("Vermelho", "Laranja")]
    [InlineData("Laranja", "Laranja")]
    [InlineData("Preto", "Preto")]
    [InlineData("Verde", "Verde")]
    public void Legacy_red_reads_as_orange(string stored, string expected)
        => Assert.Equal(expected, ThreeColorDraw.ColorOf(stored));

    [Theory]
    [InlineData("Time A")]
    [InlineData("Time B")]
    [InlineData("Time 1")]
    [InlineData("Time 2")]
    [InlineData("Time 3")]
    [InlineData("")]
    public void Teams_without_color_stay_null(string stored)
        => Assert.Null(ThreeColorDraw.ColorOf(stored));

    [Fact]
    public void Color_catalog_and_default_active_colors_match_contract()
    {
        Assert.Equal(["Vermelho", "Verde", "Laranja", "Preto"], ThreeColorDraw.AvailableColors);
        Assert.Equal(["Vermelho", "Verde", "Laranja"], ThreeColorDraw.DefaultActiveColors);
        Assert.Equal(["Time 1", "Time 2", "Time 3"], ThreeColorDraw.TeamNames);
    }

    [Fact]
    public void Draw_with_team_names_returns_named_teams()
    {
        var r = ThreeColorDraw.Draw(Roster(15, keepers: 3), "team-names", ThreeColorDraw.TeamNames);

        Assert.Equal(["Time 1", "Time 2", "Time 3"], r.Teams.Select(t => t.Color));
        Assert.Equal([0, 1, 2], r.Teams.Select(t => t.SortOrder));
        var ids = r.Teams.SelectMany(t => t.Members).Select(m => m.PlayerProfileId).ToList();
        Assert.Equal(15, ids.Count);
        Assert.Equal(15, ids.Distinct().Count());
    }

    [Fact]
    public void Validate_active_colors_accepts_catalog_trios()
    {
        ThreeColorDraw.ValidateActiveColors(["Preto", "Verde", "Laranja"]);
        ThreeColorDraw.ValidateActiveColors(["Vermelho", "Verde", "Laranja"]);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("Vermelho,Verde")]
    [InlineData("Vermelho,Verde,Laranja,Preto")]
    [InlineData("Vermelho,Vermelho,Verde")]
    [InlineData("Azul,Verde,Laranja")]
    public void Validate_active_colors_rejects_invalid_lists(string? csv)
    {
        IReadOnlyList<string>? colors = csv is null ? null : csv.Split(',');
        Assert.Throws<DomainException>(() => ThreeColorDraw.ValidateActiveColors(colors));
    }

    [Fact]
    public void Group_settings_active_colors_default_to_light_trio()
    {
        Assert.Equal(["Vermelho", "Verde", "Laranja"], new GroupSettings().GetActiveTeamColors());
        Assert.Equal(["Vermelho", "Verde", "Laranja"], GroupSettings.Parse("{}").GetActiveTeamColors());
        Assert.Equal(["Vermelho", "Verde", "Laranja"], GroupSettings.Parse("""{"DefaultPlayerLimit":10}""").GetActiveTeamColors());
        Assert.Equal(["Vermelho", "Verde", "Laranja"], new GroupSettings { ActiveTeamColors = [] }.GetActiveTeamColors());
    }

    [Fact]
    public void Group_settings_invalid_active_colors_fall_back_to_light_trio()
    {
        Assert.Equal(["Vermelho", "Verde", "Laranja"], new GroupSettings { ActiveTeamColors = ["Preto", "Preto", "Azul"] }.GetActiveTeamColors());
        Assert.Equal(["Vermelho", "Verde", "Laranja"], new GroupSettings { ActiveTeamColors = ["Preto", "Preto", "Laranja"] }.GetActiveTeamColors());
        Assert.Equal(["Vermelho", "Verde", "Laranja"], new GroupSettings { ActiveTeamColors = ["Preto", "Verde"] }.GetActiveTeamColors());
        Assert.Equal(["Vermelho", "Verde", "Laranja"], new GroupSettings { ActiveTeamColors = ["Preto", "Verde", "Azul"] }.GetActiveTeamColors());
        Assert.Equal(["Vermelho", "Verde", "Laranja"], new GroupSettings { ActiveTeamColors = ["Preto", "Verde", "Laranja", "Vermelho"] }.GetActiveTeamColors());
    }

    [Fact]
    public void Group_settings_roundtrip_preserves_active_colors()
    {
        var settings = new GroupSettings { ActiveTeamColors = ["Preto", "Verde", "Laranja"] };

        var parsed = GroupSettings.Parse(settings.ToJson());

        Assert.Equal(["Preto", "Verde", "Laranja"], parsed.ActiveTeamColors);
        Assert.Equal(["Preto", "Verde", "Laranja"], parsed.GetActiveTeamColors());
    }

    [Theory]
    [InlineData("Vermelho", null, "Laranja")]
    [InlineData("Vermelho", "", null)]
    [InlineData("Vermelho", "   ", null)]
    [InlineData("Preto", null, "Preto")]
    [InlineData("Time 1", null, null)]
    [InlineData("Time 1", "Vermelho", "Vermelho")]
    [InlineData("Time 1", " Preto ", "Preto")]
    [InlineData("Time 2", "Preto", "Preto")]
    [InlineData("Time 3", "Verde", "Verde")]
    [InlineData("Time 3", "Laranja", "Laranja")]
    [InlineData("Time 1", "Azul", null)]
    public void ColorOf_match_team_reads_literal_color_or_legacy_name(string name, string? color, string? expected)
    {
        var team = new MatchTeam { Name = name, Color = color };

        Assert.Equal(expected, ThreeColorDraw.ColorOf(team));
    }
}
