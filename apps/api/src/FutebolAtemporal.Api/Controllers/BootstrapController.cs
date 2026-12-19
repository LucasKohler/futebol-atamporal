using FutebolAtemporal.Application.Abstractions;
using FutebolAtemporal.Application.Auth;
using FutebolAtemporal.Application.Matches;
using FutebolAtemporal.Application.Notifications;
using FutebolAtemporal.Application.Payments;
using FutebolAtemporal.Application.Results;
using FutebolAtemporal.Infrastructure.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FutebolAtemporal.Api.Controllers;

public sealed record HomeBootstrapDto(
    UserDto User,
    GroupDto? Group,
    MatchDetailDto? Upcoming,
    MyPaymentsDto? MyPayments,
    SeasonStatsDto? Season,
    object? PlayerHistory,
    MyNotificationsResponseDto? Notifications);

[ApiController]
[Authorize]
[Route("api/home")]
public sealed class BootstrapController : ControllerBase
{
    private readonly IAuthService _auth;
    private readonly IGroupQueryService _groups;
    private readonly IMatchService _matches;
    private readonly IPixPaymentService _pix;
    private readonly IRoundResultService _rounds;
    private readonly IStatsService _stats;
    private readonly INotificationService _notifications;

    public BootstrapController(
        IAuthService auth,
        IGroupQueryService groups,
        IMatchService matches,
        IPixPaymentService pix,
        IRoundResultService rounds,
        IStatsService stats,
        INotificationService notifications)
    {
        _auth = auth;
        _groups = groups;
        _matches = matches;
        _pix = pix;
        _rounds = rounds;
        _stats = stats;
        _notifications = notifications;
    }

    /// <summary>Dados iniciais da Home em uma única resposta HTTP (sessão + grupo + painéis).</summary>
    [HttpGet("bootstrap")]
    public async Task<ActionResult<HomeBootstrapDto>> Bootstrap(CancellationToken ct)
    {
        var user = await _auth.GetCurrentUserAsync(ct);
        if (user is null) return Unauthorized();

        var group = await _groups.GetCurrentGroupAsync(user.Id, ct);
        if (group is null)
            return Ok(new HomeBootstrapDto(user, null, null, null, null, null, null));

        // Sequencial de propósito: o AppDbContext é scoped e não aceita operações concorrentes.
        var upcoming = await _matches.GetUpcomingAsync(user.Id, group.Id, ct);
        var myPayments = await _pix.GetMyPaymentsAsync(user.Id, group.Id, ct);
        var localToday = GroupClock.LocalDate(DateTimeOffset.UtcNow, group.TimeZoneId);
        var season = await _rounds.GetSeasonAsync(user.Id, group.Id, year: localToday.Year, month: localToday.Month, ct: ct, allTime: false);
        object? playerHistory = null;
        if (user.PlayerProfileId is { } playerProfileId)
            playerHistory = await _stats.GetPlayerHistoryAsync(user.Id, playerProfileId, ct);
        var notifications = await _notifications.GetMyNotificationsAsync(user.Id, group.Id, before: null, limit: 1, ct: ct);

        return Ok(new HomeBootstrapDto(user, group, upcoming, myPayments, season, playerHistory, notifications));
    }
}
