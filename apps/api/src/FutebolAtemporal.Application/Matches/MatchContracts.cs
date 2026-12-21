using System.Text.Json;
using System.Text.Json.Serialization;
using FutebolAtemporal.Domain.Enums;

namespace FutebolAtemporal.Application.Matches;

public sealed record CreateMatchRequest(
    Guid GroupId,
    string? Title,
    DateTimeOffset StartsAt,
    string Location,
    int? PlayerLimit,
    bool OpenRegistrations,
    int? GoalkeeperLimit = null);

public sealed record UpdateMatchRequest(
    string? Title,
    DateTimeOffset StartsAt,
    string Location,
    int? PlayerLimit,
    string? Notes,
    int? GoalkeeperLimit = null);

public sealed record MatchDto(
    Guid Id,
    Guid GroupId,
    string? Title,
    DateTimeOffset StartsAt,
    string Location,
    int PlayerLimit,
    string Status,
    string? Notes,
    int ConfirmedCount,
    int WaitlistCount,
    int SpotsRemaining,
    int GoalkeeperLimit = 4,
    int GoalkeeperConfirmedCount = 0,
    int GoalkeeperWaitlistCount = 0,
    int GoalkeeperSpotsRemaining = 0);

public sealed record RegistrationPlayerDto(
    Guid RegistrationId,
    Guid PlayerProfileId,
    string DisplayName,
    string Status,
    string PriorityClass,
    int? WaitlistPosition,
    decimal? SkillRating, // somente para administradores do grupo
    DateTimeOffset? EnteredAt = null, // UTC: confirmação para confirmados, última entrada na fila para a fila
    bool CanPlayGoalkeeper = false,
    string PrimaryRole = "Line",
    decimal? GoalkeeperRating = null,
    string Slot = "Line");

public sealed record MatchDetailDto(
    MatchDto Match,
    string? MyStatus,
    int? MyWaitlistPosition,
    IReadOnlyList<RegistrationPlayerDto> Confirmed,
    IReadOnlyList<RegistrationPlayerDto> Waitlist,
    int Version,
    string GroupTimeZoneId,
    RegistrationWindowsDto RegistrationWindows,
    /// <summary>cancellation-fine: valor da multa se o jogador logado sair agora; null = sem multa.</summary>
    decimal? LeaveFineAmount = null,
    IReadOnlyList<RegistrationPlayerDto>? GoalkeeperConfirmed = null,
    IReadOnlyList<RegistrationPlayerDto>? GoalkeeperWaitlist = null,
    string? MySlot = null,
    bool CanPlayGoalkeeper = false,
    string? PrimaryRole = null);

public sealed record RegistrationWindowsDto(
    bool IsConfigured,
    DateTimeOffset? MonthlyOpensAt,
    DateTimeOffset? CasualOpensAt,
    DateTimeOffset ServerNowUtc,
    string MyEligibility,
    bool IsAdminEarlyBypass,
    bool CanJoinNow,
    DateTimeOffset? MyOpensAt,
    string? ReasonCode);

public sealed record JoinMatchRequest(string? Reason = null, string? Slot = null, bool SwitchSlot = false);
public sealed record UpdateRegistrationWindowsRequest(
    [property: JsonRequired] string? MonthlyOpensAt, [property: JsonRequired] string? CasualOpensAt,
    int? ExpectedVersion, string? Reason);
public sealed record MoveWaitlistRequest(Guid PlayerProfileId, int TargetPosition, int? ExpectedVersion, string? Reason);
public sealed record AdminEnrollRequest(
    Guid PlayerProfileId, string Placement, int? TargetWaitlistPosition, Guid? DemotePlayerProfileId,
    int? ExpectedVersion, string? Reason, string? Slot = null);
public sealed record AdjustRegistrationStatusRequest(
    string TargetStatus, int? TargetWaitlistPosition, bool? PromoteNext, Guid? DemotePlayerProfileId,
    int? ExpectedVersion, string? Reason, int? DemoteToPosition = null);

public sealed record WaitlistAuditDto(
    Guid Id, Guid ActorUserId, DateTimeOffset CreatedAt, string Action, string Reason, int Version,
    JsonElement Before, JsonElement After, JsonElement Details);

public interface IMatchService
{
    Task<MatchDto> CreateAsync(Guid userId, CreateMatchRequest request, CancellationToken ct = default);
    Task<MatchDto> UpdateAsync(Guid userId, Guid matchId, UpdateMatchRequest request, CancellationToken ct = default);
    Task<MatchDto> TransitionAsync(Guid userId, Guid matchId, MatchStatus target, CancellationToken ct = default);
    Task<MatchDetailDto?> GetAsync(Guid userId, Guid matchId, CancellationToken ct = default);
    Task<MatchDetailDto?> GetUpcomingAsync(Guid userId, Guid groupId, CancellationToken ct = default);
    Task<IReadOnlyList<MatchDto>> ListAsync(Guid userId, Guid groupId, CancellationToken ct = default);
}

public interface IRegistrationService
{
    Task<MatchDetailDto> JoinAsync(Guid userId, Guid matchId, JoinMatchRequest? request, CancellationToken ct = default);
    Task<MatchDetailDto> UpdateWindowsAsync(Guid userId, Guid matchId, UpdateRegistrationWindowsRequest request, CancellationToken ct);
    Task<MatchDetailDto> MoveAsync(Guid userId, Guid matchId, MoveWaitlistRequest request, CancellationToken ct);
    Task<MatchDetailDto> AdminEnrollAsync(Guid userId, Guid matchId, AdminEnrollRequest request, CancellationToken ct);
    Task<MatchDetailDto> AdjustStatusAsync(Guid userId, Guid matchId, Guid playerProfileId, AdjustRegistrationStatusRequest request, CancellationToken ct);
    Task<IReadOnlyList<WaitlistAuditDto>> GetAuditAsync(Guid userId, Guid matchId, int limit, int offset, CancellationToken ct);
    Task<MatchDetailDto> LeaveAsync(Guid userId, Guid matchId, CancellationToken ct = default);
    Task<MatchDetailDto> AdminRemoveAsync(Guid userId, Guid matchId, Guid playerProfileId, CancellationToken ct = default);
}

// ---------- registration-openings: agenda semanal de aberturas ----------

/// <summary>Dias como DayOfWeek (0 = domingo); horários "HH:mm" no fuso do grupo. Next* = próxima ocorrência calculada.</summary>
public sealed record RegistrationScheduleDto(
    bool Enabled, int MatchDay, string MatchTime, string Location, string? Title, int PlayerLimit,
    int MonthlyOpenDay, string MonthlyOpenTime, int CasualOpenDay, string CasualOpenTime,
    bool AutoPromoteWaitlist, string GroupTimeZoneId,
    DateTimeOffset? NextStartsAt, DateTimeOffset? NextMonthlyOpensAt, DateTimeOffset? NextCasualOpensAt,
    bool CancellationFineEnabled = false, string CancellationFineDeadline = "17:00", decimal CancellationFineAmount = 15m,
    SchedulerSyncDto? SchedulerSync = null,
    int DefaultPlayerLimit = 21, int DefaultGoalkeeperLimit = 4);

/// <summary>
/// deploy-custo-zero: resultado da última reconciliação do job do Cloud Scheduler. A pendência usa um
/// código estável (<see cref="SyncFailedCode"/>) e nunca carrega segredos ou detalhes do provedor.
/// </summary>
public sealed record SchedulerSyncDto(bool Pending, string? Code)
{
    public const string SyncFailedCode = "scheduler_sync_failed";
}

public sealed record UpdateRegistrationScheduleRequest(
    bool Enabled, int MatchDay, string MatchTime, string Location, string? Title, int PlayerLimit,
    int MonthlyOpenDay, string MonthlyOpenTime, int CasualOpenDay, string CasualOpenTime,
    bool AutoPromoteWaitlist,
    bool CancellationFineEnabled = false, string? CancellationFineDeadline = null, decimal? CancellationFineAmount = null);

public sealed record OpenNowRequest(string? Reason, int? ExpectedVersion);

public interface IRegistrationScheduleService
{
    Task<RegistrationScheduleDto> GetAsync(Guid userId, Guid groupId, CancellationToken ct = default);
    Task<RegistrationScheduleDto> UpdateAsync(Guid userId, Guid groupId, UpdateRegistrationScheduleRequest request, CancellationToken ct = default);

    /// <summary>Com a agenda ativa e nenhuma partida em andamento ou futura, cria a próxima (idempotente). Retorna o id criado, se houver.</summary>
    Task<Guid?> EnsureNextMatchAsync(Guid groupId, CancellationToken ct = default);

    /// <summary>Envia uma única vez o aviso "Lista da pelada liberada" das janelas que já abriram. Retorna quantas janelas avisou.</summary>
    Task<int> NotifyDueOpeningsAsync(CancellationToken ct = default);

    /// <summary>Admin: antecipa as duas janelas da partida para agora (com motivo auditado).</summary>
    Task<MatchDetailDto> OpenNowAsync(Guid userId, Guid matchId, OpenNowRequest request, CancellationToken ct = default);
}
