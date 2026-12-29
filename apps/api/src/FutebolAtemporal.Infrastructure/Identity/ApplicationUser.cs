using Microsoft.AspNetCore.Identity;

namespace FutebolAtemporal.Infrastructure.Identity;

public class ApplicationUser : IdentityUser<Guid>
{
    public string DisplayName { get; set; } = string.Empty;
    public string? Nickname { get; set; }
    public bool IsActive { get; set; } = true;
    /// <summary>
    /// Conta pré-criada que ainda não fez o primeiro acesso: pode criar a senha só com o celular. Desliga na
    /// ativação e nunca volta. "Sem senha" sozinho não basta: uma conta já usada também pode ficar sem senha.
    /// </summary>
    public bool AwaitingFirstAccess { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}
