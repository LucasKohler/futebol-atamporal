using FutebolAtemporal.Domain.Exceptions;
using FutebolAtemporal.Domain.Services;

namespace FutebolAtemporal.Domain.Tests;

public class GoalkeeperRotationTests
{
    private static Guid P(int i) => new($"00000000-0000-0000-0000-{i:D12}");
    private static readonly Guid Orange = P(901);
    private static readonly Guid Black = P(902);
    private static readonly Guid Green = P(903);
    private static readonly Guid[] Teams = [Orange, Black, Green];

    // Goleiros do rodízio: 1 e 2 (Dupla 1), 3 e 4 (Dupla 2). Linha: 11 e 12 Laranja, 21 Preto, 31 Verde.
    private static readonly IReadOnlyList<IReadOnlyList<Guid>> Pairs = [[P(1), P(2)], [P(3), P(4)]];
    private static readonly HashSet<Guid> Everyone = [P(1), P(2), P(3), P(4)];

    private static RoundSheet Sheet(IReadOnlyList<RoundGame> games, params RoundGoal[] goals) => new(
        [
            new(P(1), Guid.Empty, true, true), new(P(2), Guid.Empty, true, true),
            new(P(3), Guid.Empty, true, true), new(P(4), Guid.Empty, false, true),
            new(P(11), Orange, true, false), new(P(12), Orange, true, false),
            new(P(21), Black, true, false), new(P(31), Green, true, false)
        ],
        games, goals, null, null, null, RoundRules.CurrentRulesVersion);

    private static RoundGame Game(int order, Guid home, Guid away, int h, int a, int hk, int ak, Guid? pen = null, params RoundPenaltySave[] saves)
        => new(order, home, away, h, a, P(1000 + order), PenaltyWinnerTeamId: pen, PenaltySaves: saves, HomeGoalkeeperId: P(hk), AwayGoalkeeperId: P(ak));

    [Fact]
    public void Pairs_alternate_every_game_starting_with_the_first()
    {
        Assert.Equal((P(1), P(2)), GoalkeeperRotation.Next(Pairs, [], Everyone));
        Assert.Equal((P(3), P(4)), GoalkeeperRotation.Next(Pairs, [Game(1, Orange, Black, 0, 0, 1, 2)], Everyone));
        Assert.Equal((P(1), P(2)), GoalkeeperRotation.Next(Pairs, [Game(1, Orange, Black, 0, 0, 1, 2), Game(2, Orange, Green, 0, 0, 3, 4)], Everyone));
    }

    [Fact]
    public void With_one_goalkeeper_missing_the_other_three_take_turns()
    {
        foreach (var missing in Everyone)
        {
            var present = Everyone.Where(id => id != missing).ToHashSet();
            var games = new List<RoundGame>();
            for (var order = 1; order <= 6; order++)
            {
                var (home, away) = GoalkeeperRotation.Next(Pairs, games, present);
                Assert.NotEqual(home, away);
                games.Add(new RoundGame(order, Orange, Black, 0, 0, P(1000 + order), HomeGoalkeeperId: home, AwayGoalkeeperId: away));
            }
            Assert.All(present, id => Assert.Equal(4, games.Count(g => g.HomeGoalkeeperId == id || g.AwayGoalkeeperId == id)));
        }
    }

    [Fact]
    public void A_manual_choice_is_followed_by_who_stayed_out()
    {
        // O admin misturou as duplas na partida 1: a sugestão seguinte é quem ficou de fora.
        var (home, away) = GoalkeeperRotation.Next(Pairs, [Game(1, Orange, Black, 0, 0, 1, 3)], Everyone);
        Assert.Equal((P(2), P(4)), (home, away));
    }

    [Fact]
    public void Goalkeeper_stats_follow_the_side_defended_in_each_game()
    {
        var sheet = Sheet(
            [
                // Goleiro 1 vence pelo Laranja, fazendo um gol; o gol contra do goleiro 2 (Preto) conta para o Laranja.
                Game(1, Orange, Black, 2, 0, 1, 2),
                // Goleiro 1 agora está no Preto e vence nos pênaltis, com 2 defesas.
                Game(2, Orange, Black, 0, 0, 3, 1, Black, new RoundPenaltySave(P(1), 2)),
            ],
            new RoundGoal(1, P(1), false), new RoundGoal(1, P(2), true));

        RoundRules.Validate(sheet, Teams);
        var lines = RoundRules.PlayerLines(sheet, Teams).ToDictionary(l => l.PlayerProfileId);

        Assert.Equal((2, 1, 1, 2), (lines[P(1)].GamesWon, lines[P(1)].GamesWonOnPenalties, lines[P(1)].Goals, lines[P(1)].PenaltySaves));
        Assert.Equal((0, 1), (lines[P(2)].GamesWon, lines[P(2)].OwnGoals));
        Assert.All([P(1), P(2), P(3), P(4)], id => Assert.False(lines[id].RoundWon));
        Assert.Equal(3, RoundRules.Standings(sheet, Teams).Count);
    }

    [Fact]
    public void Invalid_goalkeepers_are_refused()
    {
        void Refused(string part, RoundSheet sheet)
            => Assert.Contains(part, Assert.Throws<DomainException>(() => RoundRules.Validate(sheet, Teams)).Message);

        Refused("goleiro diferente", Sheet([Game(1, Orange, Black, 0, 0, 1, 1, Orange)]));
        Refused("ausente", Sheet([Game(1, Orange, Black, 0, 0, 1, 4, Orange)]));
        Refused("não está no rodízio", Sheet([Game(1, Orange, Black, 0, 0, 1, 11, Orange)]));
        Refused("não jogou por nenhuma", Sheet([Game(1, Orange, Black, 0, 0, 1, 2, Orange, new RoundPenaltySave(P(3), 1))]));
        Refused("não joga em nenhum", Sheet([Game(1, Orange, Black, 1, 0, 1, 2)], new RoundGoal(1, P(3), false)));
    }
}
