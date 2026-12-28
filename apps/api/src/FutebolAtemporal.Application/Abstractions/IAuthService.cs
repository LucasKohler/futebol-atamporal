using FutebolAtemporal.Application.Auth;

namespace FutebolAtemporal.Application.Abstractions;

public interface IAuthService
{
    Task<(bool Succeeded, string? Error)> RegisterAsync(RegisterRequest request, CancellationToken ct = default);
    Task<(bool Succeeded, string? Error, string? Code)> LoginAsync(LoginRequest request, CancellationToken ct = default);
    /// <summary>Diz o próximo passo do login para o celular (<see cref="PhoneLookupStatus"/>).</summary>
    Task<(string? Status, string? Error)> LookupPhoneAsync(PhoneLookupRequest request, CancellationToken ct = default);
    /// <summary>Cria a senha de uma conta que nunca fez o primeiro acesso e abre a sessão.</summary>
    Task<(bool Succeeded, int Status, string? Error, string? Code)> CompleteFirstAccessAsync(FirstAccessRequest request, CancellationToken ct = default);
    Task LogoutAsync(CancellationToken ct = default);
    Task<UserDto?> GetCurrentUserAsync(CancellationToken ct = default);
    /// <summary>Retorna (ok, httpStatus, erro, código). Funciona só enquanto o admin não tem senha.</summary>
    Task<(bool Succeeded, int Status, string? Error, string? Code)> SetupFirstAdminAsync(AdminSetupRequest request, CancellationToken ct = default);
    Task<(bool Succeeded, int Status, string? Error, string? Code)> RecoverAdminAsync(AdminRecoveryRequest request, CancellationToken ct = default);
    Task AdminResetPasswordAsync(Guid adminUserId, Guid groupId, Guid playerProfileId, AdminResetPasswordRequest request, CancellationToken ct = default);
}

public interface IGroupQueryService
{
    Task<GroupDto?> GetCurrentGroupAsync(Guid userId, CancellationToken ct = default);
    Task<GroupDto?> GetByIdAsync(Guid groupId, Guid userId, CancellationToken ct = default);
    Task<IReadOnlyList<GroupPlayerDto>> ListPlayersAsync(Guid userId, Guid groupId, CancellationToken ct = default);
    Task<GroupPlayerDto> AddPlayerAsync(Guid userId, Guid groupId, AddPlayerRequest request, CancellationToken ct = default);
    /// <summary>Corrige o celular de quem ainda não fez o primeiro acesso.</summary>
    Task<GroupPlayerDto> SetPhoneAsync(Guid userId, Guid groupId, Guid playerProfileId, string? phone, CancellationToken ct = default);
    Task<GroupPlayerDto> SetNicknameAsync(Guid userId, Guid groupId, Guid playerProfileId, string? nickname, CancellationToken ct = default);
    Task<GroupPlayerDto> SetRatingsAsync(Guid userId, Guid groupId, Guid playerProfileId, SetRatingsRequest request, CancellationToken ct = default);
}

public sealed record GroupDto(
    Guid Id,
    string Name,
    string Slug,
    string TimeZoneId,
    string Role,
    int DefaultPlayerLimit = 21,
    int DefaultGoalkeeperLimit = 4);
