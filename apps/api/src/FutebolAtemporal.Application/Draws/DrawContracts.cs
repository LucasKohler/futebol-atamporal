using FutebolAtemporal.Domain.Enums;

namespace FutebolAtemporal.Application.Draws;

/// <summary>Notas (SkillRating = linha, GoalkeeperRating) só vêm para administradores; para jogadores são null.</summary>
public sealed record DrawMemberDto(
    Guid PlayerProfileId,
    string DisplayName,
    string Role,
    decimal? SkillRating,
    decimal? GoalkeeperRating);

/// <summary>Color é null em sorteios antigos (Time A/B). Métricas de nota só para administradores.</summary>
public sealed record DrawTeamDto(
    Guid Id,
    string Name,
    string? Color,
    int SortOrder,
    int LineCount,
    decimal? LineSum,
    decimal? LineAverage,
    string? GoalkeeperName,
    decimal? GoalkeeperRating,
    IReadOnlyList<DrawMemberDto> Members,
    decimal? TotalSkill);

/// <summary>Dupla de goleiros do rodízio (só existe quando há 4 goleiros, que ficam fora dos times).</summary>
public sealed record GoalkeeperPairDto(Guid Id, string Name, IReadOnlyList<DrawMemberDto> Members);

/// <summary>
/// Prévia/escalação com métricas em dois eixos separados (linha e goleiro).
/// RosterChanged: a lista de confirmados mudou depois do sorteio e ele precisa ser refeito ou revisado.
/// Para jogadores: só sorteio confirmado, sem notas, métricas, avisos nem bloqueios.
/// </summary>
public sealed record DrawDto(
    Guid Id,
    Guid MatchId,
    string Seed,
    string Status,
    int TeamCount,
    string? AlgorithmVersion,
    bool IsLegacy,
    DateTimeOffset CreatedAt,
    DateTimeOffset? ConfirmedAt,
    decimal? StrengthDelta,
    decimal? LineAverageSpread,
    decimal? LineSumSpread,
    int LineCountSpread,
    int TotalCountSpread,
    int GoalkeepersAssigned,
    decimal? GoalkeeperSpread,
    IReadOnlyList<string> Warnings,
    IReadOnlyList<string> Blockers,
    bool RosterChanged,
    IReadOnlyList<string> RosterChanges,
    bool CanConfirm,
    bool IsLocked,
    IReadOnlyList<DrawTeamDto> Teams,
    IReadOnlyList<GoalkeeperPairDto> GoalkeeperPairs);

public interface IDrawService
{
    Task<DrawDto> CreateDrawAsync(Guid userId, Guid matchId, string? seed, CancellationToken ct = default);
    Task<DrawDto> CreateManualDrawAsync(Guid userId, Guid matchId, CreateManualDrawRequest request, CancellationToken ct = default);
    Task<DrawDto> ConfirmDrawAsync(Guid userId, Guid matchId, Guid drawId, CancellationToken ct = default);
    Task<DrawDto?> GetCurrentAsync(Guid userId, Guid matchId, CancellationToken ct = default);
    Task<DrawDto> SwapPlayersAsync(Guid userId, Guid matchId, Guid drawId, Guid playerA, Guid playerB, CancellationToken ct = default);
    Task<DrawDto> UpdateRosterAsync(Guid userId, Guid matchId, Guid drawId, UpdateDrawRosterRequest request, CancellationToken ct = default);
    Task<DrawDto> UpdateColorsAsync(Guid userId, Guid matchId, Guid drawId, UpdateDrawColorsRequest request, CancellationToken ct = default);
    Task<DrawDto> UpdateGoalkeeperPairsAsync(Guid userId, Guid matchId, Guid drawId, UpdateGoalkeeperPairsRequest request, CancellationToken ct = default);
    Task<TeamColorsDto> GetTeamColorsAsync(Guid userId, Guid groupId, CancellationToken ct = default);
    Task<TeamColorsDto> UpdateTeamColorsAsync(Guid userId, Guid groupId, UpdateTeamColorsRequest request, CancellationToken ct = default);
}

public sealed record ManualDrawMember(Guid PlayerProfileId, TeamRole Role);

/// <summary>Time informado na montagem/edição manual; TeamId e Name identificam o time salvo na edição do elenco.</summary>
public sealed record ManualDrawTeam(Guid? TeamId, string? Name, string? Color, IReadOnlyList<ManualDrawMember> Members);

public sealed record CreateManualDrawRequest(IReadOnlyList<ManualDrawTeam> Teams);

public sealed record UpdateDrawRosterRequest(IReadOnlyList<ManualDrawTeam> Teams);

/// <summary>Cor atribuída a um time do sorteio; TeamId ou SortOrder/Name identificam o time.</summary>
public sealed record DrawColorAssignment(Guid? TeamId, string? TeamName, int? SortOrder, string? Color);

public sealed record UpdateDrawColorsRequest(IReadOnlyList<DrawColorAssignment> Teams);

/// <summary>As duas duplas do rodízio, com os 4 goleiros do sorteio.</summary>
public sealed record UpdateGoalkeeperPairsRequest(IReadOnlyList<IReadOnlyList<Guid>>? Pairs);

public sealed record TeamColorsDto(IReadOnlyList<string> AvailableColors, IReadOnlyList<string> ActiveColors);

public sealed record UpdateTeamColorsRequest(IReadOnlyList<string>? ActiveColors);
