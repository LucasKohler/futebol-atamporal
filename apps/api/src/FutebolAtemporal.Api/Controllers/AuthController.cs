using System.Security.Claims;
using FutebolAtemporal.Application.Abstractions;
using FutebolAtemporal.Application.Auth;
using FutebolAtemporal.Domain.Exceptions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace FutebolAtemporal.Api.Controllers;

[ApiController]
[Route("api/auth")]
public sealed class AuthController : ControllerBase
{
    /// <summary>Limite de tentativas das rotas anônimas que recebem só o celular (Program.cs).</summary>
    public const string PhoneRateLimit = "auth-phone";

    private readonly IAuthService _auth;
    private readonly IConfiguration _configuration;

    public AuthController(IAuthService auth, IConfiguration configuration)
    {
        _auth = auth;
        _configuration = configuration;
    }

    [HttpPost("register")]
    [AllowAnonymous]
    public async Task<IActionResult> Register([FromBody] RegisterRequest request, CancellationToken ct)
    {
        // Decisão do Lucas: só entra quem o admin colocou no grupo. O cadastro aberto fica para as suítes de teste.
        if (!_configuration.GetValue("Auth:AllowSelfRegistration", false))
            return StatusCode(StatusCodes.Status403Forbidden,
                new { title = "Cadastro fechado", detail = "Peça ao admin do grupo para te adicionar.", code = "registration_closed" });

        var (ok, error) = await _auth.RegisterAsync(request, ct);
        if (!ok) return BadRequest(new { title = "Registro falhou", detail = error });
        var me = await _auth.GetCurrentUserAsync(ct);
        return Ok(me);
    }

    /// <summary>Primeira etapa do login: com o celular, diz se pede a senha, cria a senha ou recusa.</summary>
    [HttpPost("phone")]
    [AllowAnonymous]
    [EnableRateLimiting(PhoneRateLimit)]
    public async Task<IActionResult> LookupPhone([FromBody] PhoneLookupRequest request, CancellationToken ct)
    {
        var (status, error) = await _auth.LookupPhoneAsync(request, ct);
        return status is null
            ? BadRequest(new { title = "Celular inválido", detail = error, code = "invalid_phone" })
            : Ok(new PhoneLookupResponse(status));
    }

    /// <summary>Cria a senha da conta pré-criada que nunca entrou. Conta já ativada ou de admin é recusada.</summary>
    [HttpPost("first-access")]
    [AllowAnonymous]
    [EnableRateLimiting(PhoneRateLimit)]
    public async Task<IActionResult> FirstAccess([FromBody] FirstAccessRequest request, CancellationToken ct)
    {
        var (ok, status, error, code) = await _auth.CompleteFirstAccessAsync(request, ct);
        if (!ok) return StatusCode(status, new { title = "Primeiro acesso falhou", detail = error, code });
        return Ok(await _auth.GetCurrentUserAsync(ct));
    }

    [HttpPost("login")]
    [AllowAnonymous]
    public async Task<IActionResult> Login([FromBody] LoginRequest request, CancellationToken ct)
    {
        var (ok, error, code) = await _auth.LoginAsync(request, ct);
        if (!ok) return Unauthorized(new { title = "Login falhou", detail = error, code });
        var me = await _auth.GetCurrentUserAsync(ct);
        return Ok(me);
    }

    /// <summary>Cria a senha do primeiro admin com o código de configuração; depois fica desativado.</summary>
    [HttpPost("admin-setup")]
    [AllowAnonymous]
    public async Task<IActionResult> AdminSetup([FromBody] AdminSetupRequest request, CancellationToken ct)
    {
        var (ok, status, error, code) = await _auth.SetupFirstAdminAsync(request, ct);
        if (!ok) return StatusCode(status, new { title = "Configuração do admin falhou", detail = error, code });
        return Ok(await _auth.GetCurrentUserAsync(ct));
    }

    /// <summary>Recuperação do admin: código temporário do operador, uso único, só para o celular do admin.</summary>
    [HttpPost("admin-recovery")]
    [AllowAnonymous]
    public async Task<IActionResult> AdminRecovery([FromBody] AdminRecoveryRequest request, CancellationToken ct)
    {
        var (ok, status, error, code) = await _auth.RecoverAdminAsync(request, ct);
        if (!ok) return StatusCode(status, new { title = "Recuperação do admin falhou", detail = error, code });
        return Ok(await _auth.GetCurrentUserAsync(ct));
    }

    [HttpPost("logout")]
    [Authorize]
    public async Task<IActionResult> Logout(
        [FromBody(EmptyBodyBehavior = Microsoft.AspNetCore.Mvc.ModelBinding.EmptyBodyBehavior.Allow)] LogoutRequest? body,
        CancellationToken ct)
    {
        // Sem corpo ou sem expectedUserId: logout incondicional (clientes antigos).
        // Com expectedUserId: uma aba desatualizada da conta A não encerra a sessão vigente da conta B.
        if (body?.ExpectedUserId is not null && !SessionPrecondition.Matches(User, body.ExpectedUserId))
            return this.SessionChanged();

        await _auth.LogoutAsync(ct);
        return NoContent();
    }

    [HttpGet("me")]
    [Authorize]
    public async Task<ActionResult<UserDto>> Me(CancellationToken ct)
    {
        var me = await _auth.GetCurrentUserAsync(ct);
        if (me is null) return Unauthorized();
        return Ok(me);
    }

    [HttpPut("me")]
    [HttpPatch("me")]
    [Authorize]
    public IActionResult UpdateMe([FromBody] UpdateProfileRequest request)
    {
        if (!string.IsNullOrWhiteSpace(request.DisplayName))
            throw new ForbiddenException("O nome cadastrado não pode ser alterado.");
        if (request.Nickname is not null)
            throw new ForbiddenException("Apenas administradores definem apelido.");
        return NoContent();
    }
}

[ApiController]
[Authorize]
[Route("api/groups")]
public sealed class GroupsController : ControllerBase
{
    private readonly IGroupQueryService _groups;
    private readonly IAuthService _auth;

    public GroupsController(IGroupQueryService groups, IAuthService auth)
    {
        _groups = groups;
        _auth = auth;
    }

    /// <summary>Recuperação de senha: o admin do grupo define a nova senha do jogador.</summary>
    [HttpPut("{groupId:guid}/players/{playerProfileId:guid}/password")]
    public async Task<IActionResult> ResetPassword(Guid groupId, Guid playerProfileId, [FromBody] AdminResetPasswordRequest body, CancellationToken ct)
    {
        await _auth.AdminResetPasswordAsync(User.GetUserId(), groupId, playerProfileId, body, ct);
        return NoContent();
    }

    [HttpGet("current")]
    public async Task<IActionResult> Current(CancellationToken ct)
    {
        var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!Guid.TryParse(userId, out var id)) return Unauthorized();
        var group = await _groups.GetCurrentGroupAsync(id, ct);
        if (group is null) return NotFound(new { title = "Grupo não encontrado" });
        return Ok(group);
    }

    [HttpGet("{groupId:guid}")]
    public async Task<IActionResult> GetById(Guid groupId, CancellationToken ct)
    {
        var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!Guid.TryParse(userId, out var id)) return Unauthorized();
        var group = await _groups.GetByIdAsync(groupId, id, ct);
        if (group is null) return NotFound(new { title = "Grupo não encontrado" });
        return Ok(group);
    }

    [HttpGet("{groupId:guid}/players")]
    public async Task<IActionResult> Players(Guid groupId, CancellationToken ct)
        => Ok(await _groups.ListPlayersAsync(User.GetUserId(), groupId, ct));

    /// <summary>O admin cria a conta do jogador, sem senha.</summary>
    [HttpPost("{groupId:guid}/players")]
    public async Task<IActionResult> AddPlayer(Guid groupId, [FromBody] AddPlayerRequest body, CancellationToken ct)
        => Ok(await _groups.AddPlayerAsync(User.GetUserId(), groupId, body, ct));

    [HttpPut("{groupId:guid}/players/{playerProfileId:guid}/phone")]
    public async Task<IActionResult> Phone(Guid groupId, Guid playerProfileId, [FromBody] SetPhoneRequest body, CancellationToken ct)
        => Ok(await _groups.SetPhoneAsync(User.GetUserId(), groupId, playerProfileId, body.Phone, ct));

    [HttpPut("{groupId:guid}/players/{playerProfileId:guid}/nickname")]
    public async Task<IActionResult> Nickname(Guid groupId, Guid playerProfileId, [FromBody] SetNicknameRequest body, CancellationToken ct)
        => Ok(await _groups.SetNicknameAsync(User.GetUserId(), groupId, playerProfileId, body.Nickname, ct));

    [HttpPut("{groupId:guid}/players/{playerProfileId:guid}/ratings")]
    public async Task<IActionResult> Ratings(Guid groupId, Guid playerProfileId, [FromBody] SetRatingsRequest body, CancellationToken ct)
        => Ok(await _groups.SetRatingsAsync(User.GetUserId(), groupId, playerProfileId, body, ct));
}
