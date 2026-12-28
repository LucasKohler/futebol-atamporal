namespace FutebolAtemporal.Application.Auth;

public sealed record RegisterRequest(string Phone, string DisplayName, string? Password);
public sealed record LoginRequest(string Phone, string? Password);
public sealed record PhoneLookupRequest(string? Phone);
/// <param name="Status"><see cref="PhoneLookupStatus"/>.</param>
public sealed record PhoneLookupResponse(string Status);

/// <summary>Próximo passo do login para um celular.</summary>
public static class PhoneLookupStatus
{
    /// <summary>Conta já ativada (ou de admin): pede a senha.</summary>
    public const string Password = "password";
    /// <summary>Conta pré-criada que nunca entrou: cria a senha.</summary>
    public const string FirstAccess = "first_access";
    /// <summary>Celular fora do grupo.</summary>
    public const string Unknown = "unknown";
}

public sealed record FirstAccessRequest(string? Phone, string? Password);
/// <summary>Conta criada pelo admin, sem senha: o jogador cria a dele no primeiro acesso.</summary>
public sealed record AddPlayerRequest(string? DisplayName, string? Phone);
public sealed record SetPhoneRequest(string? Phone);

/// <param name="ExpectedUserId">
/// Opcional (compatibilidade). Quando enviado, o logout só encerra a sessão se for igual ao usuário autenticado;
/// ausente-no-campo mantém o logout incondicional; presente porém vazio/inválido/divergente = 409 session_changed.
/// </param>
public sealed record LogoutRequest(string? ExpectedUserId = null);
/// <summary>Reset feito pelo admin do grupo: define a nova senha do jogador.</summary>
public sealed record AdminResetPasswordRequest(string? NewPassword);
/// <summary>Criação única da senha do primeiro admin, autorizada pelo código de configuração do servidor.</summary>
public sealed record AdminSetupRequest(string? SetupCode, string Phone, string? Password);
/// <summary>Recuperação do único admin com código temporário de uso único configurado pelo operador.</summary>
public sealed record AdminRecoveryRequest(string? RecoveryCode, string Phone, string? NewPassword);
public sealed record UpdateProfileRequest(string? DisplayName, string? Nickname);

public sealed record UserDto(
    Guid Id,
    string Phone,
    string RegisteredName,
    string? Nickname,
    string DisplayName,
    Guid? PlayerProfileId,
    IReadOnlyList<MembershipDto> Memberships,
    string? PrimaryRole = null);

public sealed record MembershipDto(
    Guid GroupId,
    string GroupName,
    string GroupSlug,
    string Role,
    string Status);

public sealed record GroupPlayerDto(
    Guid PlayerProfileId,
    string RegisteredName,
    string? Nickname,
    string DisplayName,
    string Phone,
    bool IsMonthlyMember,
    decimal LineRating,
    bool CanPlayGoalkeeper,
    decimal? GoalkeeperRating,
    string PrimaryRole = "Line",
    bool AwaitingFirstAccess = false);

public sealed record SetNicknameRequest(string? Nickname);

/// <summary>
/// Notas 0–10. GoalkeeperRating nulo = sem nota de goleiro (diferente de zero).
/// Para desmarcar CanPlayGoalkeeper, envie também GoalkeeperRating = null; caso contrário a API recusa.
/// </summary>
public sealed record SetRatingsRequest(
    decimal LineRating, bool CanPlayGoalkeeper, decimal? GoalkeeperRating, string? PrimaryRole = null);
