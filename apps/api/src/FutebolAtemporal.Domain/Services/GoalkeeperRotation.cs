using FutebolAtemporal.Domain.Entities;
using FutebolAtemporal.Domain.Enums;

namespace FutebolAtemporal.Domain.Services;

/// <summary>
/// Rodízio de goleiros: com exatamente 4 goleiros na lista eles não entram nos 3 times. Formam duas duplas
/// que se alternam a cada partida. No sorteio salvo cada dupla é um MatchTeam próprio ("Dupla 1" e "Dupla 2").
/// </summary>
public static class GoalkeeperRotation
{
    public const int KeeperCount = 4;
    public static readonly IReadOnlyList<string> PairNames = ["Dupla 1", "Dupla 2"];

    /// <summary>Goleiros que ficam fora dos times; vazio quando não há rodízio (diferente de 4 ou menos de 3 na linha).</summary>
    public static IReadOnlyList<T> Select<T>(IReadOnlyCollection<T> confirmed, Func<T, TeamRole> slotOf)
    {
        var keepers = confirmed.Where(p => slotOf(p) == TeamRole.Goalkeeper).ToList();
        return keepers.Count == KeeperCount && confirmed.Count - KeeperCount >= ThreeColorDraw.TeamNames.Count ? keepers : [];
    }

    public static bool IsPair(MatchTeam team) => PairNames.Contains(team.Name);

    /// <summary>Os times que jogam (sem as duplas de goleiros), na ordem do sorteio.</summary>
    public static List<MatchTeam> ColorTeams(this TeamDraw draw)
        => draw.Teams.Where(t => !IsPair(t)).OrderBy(t => t.SortOrder).ToList();

    public static List<MatchTeam> GoalkeeperPairs(this TeamDraw draw)
        => draw.Teams.Where(IsPair).OrderBy(t => t.SortOrder).ToList();

    /// <summary>
    /// Goleiros da próxima partida: a dupla que não jogou a anterior (a primeira partida é da Dupla 1).
    /// Se alguém da dupla faltou, completa com quem estiver presente na outra.
    /// </summary>
    public static (Guid? Home, Guid? Away) Next(
        IReadOnlyList<IReadOnlyList<Guid>> pairs, RoundGame? previous, IReadOnlySet<Guid> present)
    {
        int PlayedBefore(IReadOnlyList<Guid> pair)
            => previous is null ? 0 : pair.Count(id => id == previous.HomeGoalkeeperId || id == previous.AwayGoalkeeperId);

        var keepers = pairs.OrderBy(PlayedBefore).SelectMany(p => p).Where(present.Contains).Take(2).ToList();
        return (keepers.Count > 0 ? keepers[0] : null, keepers.Count > 1 ? keepers[1] : null);
    }
}
