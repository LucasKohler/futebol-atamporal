using Microsoft.AspNetCore.Mvc.ModelBinding;
﻿using System.Security.Claims;
using FutebolAtemporal.Application.Draws;
using FutebolAtemporal.Application.Matches;
using FutebolAtemporal.Application.Memberships;
using FutebolAtemporal.Application.Results;
using System.Text.Json;
using FutebolAtemporal.Domain.Enums;
using FutebolAtemporal.Domain.Exceptions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FutebolAtemporal.Api.Controllers;

internal static class UserExt
{
    public static Guid GetUserId(this ClaimsPrincipal user)
    {
        var id = user.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!Guid.TryParse(id, out var guid))
            throw new UnauthorizedAccessException();
        return guid;
    }
}

[ApiController]
[Authorize]
[Route("api/matches")]
public sealed class MatchesController : ControllerBase
{
    private readonly IMatchService _matches;
    private readonly IRegistrationService _registrations;

    public MatchesController(IMatchService matches, IRegistrationService registrations)
    {
        _matches = matches;
        _registrations = registrations;
    }

    [HttpPost]
    public async Task<ActionResult<MatchDto>> Create([FromBody] CreateMatchRequest request, CancellationToken ct)
        => Ok(await _matches.CreateAsync(User.GetUserId(), request, ct));

    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<MatchDto>>> List([FromQuery] Guid groupId, CancellationToken ct)
        => Ok(await _matches.ListAsync(User.GetUserId(), groupId, ct));

    [HttpGet("upcoming")]
    public async Task<ActionResult<MatchDetailDto>> Upcoming([FromQuery] Guid groupId, CancellationToken ct)
    {
        var detail = await _matches.GetUpcomingAsync(User.GetUserId(), groupId, ct);
        return detail is null ? NotFound() : Ok(detail);
    }

    [HttpGet("{matchId:guid}")]
    public async Task<ActionResult<MatchDetailDto>> Get(Guid matchId, CancellationToken ct)
    {
        var detail = await _matches.GetAsync(User.GetUserId(), matchId, ct);
        return detail is null ? NotFound() : Ok(detail);
    }

    [HttpPut("{matchId:guid}")]
    public async Task<ActionResult<MatchDto>> Update(Guid matchId, [FromBody] UpdateMatchRequest request, CancellationToken ct)
        => Ok(await _matches.UpdateAsync(User.GetUserId(), matchId, request, ct));

    [HttpPost("{matchId:guid}/transition")]
    public async Task<ActionResult<MatchDto>> Transition(Guid matchId, [FromBody] TransitionRequest body, CancellationToken ct)
        => Ok(await _matches.TransitionAsync(User.GetUserId(), matchId, body.Status, ct));

    [HttpPost("{matchId:guid}/join")]
    public async Task<ActionResult<MatchDetailDto>> Join(
        Guid matchId, [FromBody(EmptyBodyBehavior = EmptyBodyBehavior.Allow)] JoinMatchRequest? request, CancellationToken ct)
        => Ok(await _registrations.JoinAsync(User.GetUserId(), matchId, request, ct));

    [HttpPut("{matchId:guid}/registration-windows")]
    public async Task<ActionResult<MatchDetailDto>> UpdateRegistrationWindows(
        Guid matchId, UpdateRegistrationWindowsRequest request, CancellationToken ct)
        => Ok(await _registrations.UpdateWindowsAsync(User.GetUserId(), matchId, request, ct));

    [HttpPost("{matchId:guid}/waitlist/move")]
    public async Task<ActionResult<MatchDetailDto>> MoveWaitlist(Guid matchId, MoveWaitlistRequest request, CancellationToken ct)
        => Ok(await _registrations.MoveAsync(User.GetUserId(), matchId, request, ct));

    [HttpPost("{matchId:guid}/registrations/admin-enroll")]
    public async Task<ActionResult<MatchDetailDto>> AdminEnroll(Guid matchId, AdminEnrollRequest request, CancellationToken ct)
        => Ok(await _registrations.AdminEnrollAsync(User.GetUserId(), matchId, request, ct));

    [HttpPost("{matchId:guid}/registrations/{playerProfileId:guid}/status")]
    public async Task<ActionResult<MatchDetailDto>> AdjustRegistrationStatus(
        Guid matchId, Guid playerProfileId, AdjustRegistrationStatusRequest request, CancellationToken ct)
        => Ok(await _registrations.AdjustStatusAsync(User.GetUserId(), matchId, playerProfileId, request, ct));

    [HttpGet("{matchId:guid}/waitlist/audit")]
    public async Task<ActionResult<IReadOnlyList<WaitlistAuditDto>>> WaitlistAudit(
        Guid matchId, CancellationToken ct, [FromQuery] int limit = 20, [FromQuery] int offset = 0)
        => Ok(await _registrations.GetAuditAsync(User.GetUserId(), matchId, limit, offset, ct));

    [HttpPost("{matchId:guid}/leave")]
    public async Task<ActionResult<MatchDetailDto>> Leave(Guid matchId, CancellationToken ct)
        => Ok(await _registrations.LeaveAsync(User.GetUserId(), matchId, ct));

    [HttpPost("{matchId:guid}/registrations/{playerProfileId:guid}/remove")]
    public async Task<ActionResult<MatchDetailDto>> Remove(Guid matchId, Guid playerProfileId, CancellationToken ct)
        => Ok(await _registrations.AdminRemoveAsync(User.GetUserId(), matchId, playerProfileId, ct));
}

public sealed record TransitionRequest(MatchStatus Status);

[ApiController]
[Authorize]
[Route("api/groups/{groupId:guid}/memberships")]
public sealed class MembershipsController : ControllerBase
{
    private readonly IMembershipService _svc;
    public MembershipsController(IMembershipService svc) => _svc = svc;

    [HttpGet]
    public async Task<ActionResult> List(Guid groupId, CancellationToken ct)
        => Ok(await _svc.ListMembersAsync(User.GetUserId(), groupId, ct));

    [HttpPost]
    public async Task<ActionResult> Add(Guid groupId, [FromBody] AddMemberRequest body, CancellationToken ct)
        => Ok(await _svc.AddMemberAsync(User.GetUserId(), groupId, body.PlayerProfileId, ct));

    [HttpPost("{membershipId:guid}/status")]
    public async Task<ActionResult> Status(Guid groupId, Guid membershipId, [FromBody] StatusRequest body, CancellationToken ct)
        => Ok(await _svc.SetStatusAsync(User.GetUserId(), groupId, membershipId, body.Status, ct));

    [HttpPost("periods")]
    public async Task<ActionResult> EnsurePeriod(Guid groupId, [FromBody] PeriodRequest body, CancellationToken ct)
        => Ok(await _svc.EnsurePeriodAsync(User.GetUserId(), groupId, body.Year, body.Month, ct));

    [HttpGet("payments")]
    public async Task<ActionResult> Payments(Guid groupId, [FromQuery] int? year, [FromQuery] int? month, [FromQuery] PaymentStatus? status, CancellationToken ct)
        => Ok(await _svc.ListPaymentsAsync(User.GetUserId(), groupId, year, month, status, ct));

    [HttpPut("{membershipId:guid}/payments/{periodId:guid}")]
    public async Task<ActionResult> UpsertPayment(Guid groupId, Guid membershipId, Guid periodId, [FromBody] UpsertPaymentRequest body, CancellationToken ct)
        => Ok(await _svc.UpsertPaymentAsync(User.GetUserId(), groupId, membershipId, periodId, body, ct));
}

public sealed record AddMemberRequest(Guid PlayerProfileId);
public sealed record StatusRequest(MonthlyMembershipStatus Status);
public sealed record PeriodRequest(int Year, int Month);

[ApiController]
[Authorize]
[Route("api/matches/{matchId:guid}/draw")]
public sealed class DrawController : ControllerBase
{
    private readonly IDrawService _draws;
    public DrawController(IDrawService draws) => _draws = draws;

    [HttpGet]
    public async Task<ActionResult> Get(Guid matchId, CancellationToken ct)
    {
        var draw = await _draws.GetCurrentAsync(User.GetUserId(), matchId, ct);
        return draw is null ? NotFound() : Ok(draw);
    }

    [HttpPost]
    public async Task<ActionResult> Create(Guid matchId, [FromBody] CreateDrawRequest? body, CancellationToken ct)
        => Ok(await _draws.CreateDrawAsync(User.GetUserId(), matchId, body?.Seed, ct));

    [HttpPost("manual")]
    public async Task<ActionResult> CreateManual(Guid matchId, [FromBody] JsonElement body, CancellationToken ct)
        => Ok(await _draws.CreateManualDrawAsync(User.GetUserId(), matchId, DrawRequestJson.ParseManualDraw(body), ct));

    [HttpPost("{drawId:guid}/confirm")]
    public async Task<ActionResult> Confirm(Guid matchId, Guid drawId, CancellationToken ct)
        => Ok(await _draws.ConfirmDrawAsync(User.GetUserId(), matchId, drawId, ct));

    [HttpPost("{drawId:guid}/swap")]
    public async Task<ActionResult> Swap(Guid matchId, Guid drawId, [FromBody] SwapRequest body, CancellationToken ct)
        => Ok(await _draws.SwapPlayersAsync(User.GetUserId(), matchId, drawId, body.PlayerA, body.PlayerB, ct));
}

public sealed record CreateDrawRequest(string? Seed);
public sealed record SwapRequest(Guid PlayerA, Guid PlayerB);

[ApiController]
[Authorize]
[Route("api/matches/{matchId:guid}/draws/{drawId:guid}")]
public sealed class DrawEditingController : ControllerBase
{
    private readonly IDrawService _draws;
    public DrawEditingController(IDrawService draws) => _draws = draws;

    [HttpPut("roster")]
    public async Task<ActionResult> UpdateRoster(Guid matchId, Guid drawId, [FromBody] JsonElement body, CancellationToken ct)
        => Ok(await _draws.UpdateRosterAsync(User.GetUserId(), matchId, drawId, DrawRequestJson.ParseRoster(body), ct));

    [HttpPut("colors")]
    public async Task<ActionResult> UpdateColors(Guid matchId, Guid drawId, [FromBody] JsonElement body, CancellationToken ct)
        => Ok(await _draws.UpdateColorsAsync(User.GetUserId(), matchId, drawId, DrawRequestJson.ParseColors(body), ct));

    [HttpPut("goalkeeper-pairs")]
    public async Task<ActionResult> UpdateGoalkeeperPairs(Guid matchId, Guid drawId, [FromBody] UpdateGoalkeeperPairsRequest body, CancellationToken ct)
        => Ok(await _draws.UpdateGoalkeeperPairsAsync(User.GetUserId(), matchId, drawId, body, ct));
}

[ApiController]
[Authorize]
[Route("api/groups/{groupId:guid}/team-colors")]
public sealed class TeamColorsController : ControllerBase
{
    private readonly IDrawService _draws;
    public TeamColorsController(IDrawService draws) => _draws = draws;

    [HttpGet]
    public async Task<ActionResult> Get(Guid groupId, CancellationToken ct)
        => Ok(await _draws.GetTeamColorsAsync(User.GetUserId(), groupId, ct));

    [HttpPut]
    public async Task<ActionResult> Update(Guid groupId, [FromBody] JsonElement body, CancellationToken ct)
        => Ok(await _draws.UpdateTeamColorsAsync(User.GetUserId(), groupId, DrawRequestJson.ParseTeamColors(body), ct));
}

internal static class DrawRequestJson
{
    public static CreateManualDrawRequest ParseManualDraw(JsonElement root)
        => new(ReadManualTeams(root));

    public static UpdateDrawRosterRequest ParseRoster(JsonElement root)
        => new(ReadManualTeams(root));

    private static IReadOnlyList<ManualDrawTeam> ReadManualTeams(JsonElement root)
    {
        JsonElement teamsElement;
        if (root.ValueKind == JsonValueKind.Array)
        {
            teamsElement = root;
        }
        else if (root.ValueKind == JsonValueKind.Object)
        {
            var wrapped = GetProperty(root, "teams", "times");
            if (wrapped is null || wrapped.Value.ValueKind != JsonValueKind.Array)
                throw new DomainException("Informe a lista de exatamente 3 times.");
            teamsElement = wrapped.Value;
        }
        else
        {
            throw new DomainException("Informe a lista de exatamente 3 times.");
        }

        var teams = new List<ManualDrawTeam>();
        foreach (var item in teamsElement.EnumerateArray())
        {
            if (item.ValueKind != JsonValueKind.Object)
                throw new DomainException("Time inválido na montagem.");
            var teamId = ParseOptionalGuid(item, "teamId", "matchTeamId", "drawTeamId", "id");
            var name = ReadOptionalString(item, "name", "teamName", "nome");
            var color = ReadOptionalString(item, "color", "cor");
            var members = new List<ManualDrawMember>();
            var membersElement = GetProperty(item, "members", "players", "jogadores", "roster");
            if (membersElement is { } me && me.ValueKind is not (JsonValueKind.Null or JsonValueKind.Undefined))
            {
                if (me.ValueKind != JsonValueKind.Array)
                    throw new DomainException("Lista de jogadores inválida no time.");
                foreach (var memberElement in me.EnumerateArray())
                {
                    if (memberElement.ValueKind == JsonValueKind.String)
                    {
                        if (!Guid.TryParse(memberElement.GetString(), out var directId))
                            throw new DomainException("Jogador inválido no time.");
                        members.Add(new ManualDrawMember(directId, TeamRole.Line));
                    }
                    else if (memberElement.ValueKind == JsonValueKind.Object)
                    {
                        var idText = ReadOptionalString(memberElement, "playerProfileId", "playerId", "id");
                        if (!Guid.TryParse(idText, out var memberId))
                            throw new DomainException("Jogador inválido no time.");
                        members.Add(new ManualDrawMember(memberId, ReadRole(memberElement)));
                    }
                    else
                    {
                        throw new DomainException("Jogador inválido no time.");
                    }
                }
            }
            teams.Add(new ManualDrawTeam(teamId, name, color, members));
        }
        return teams;
    }

    public static UpdateDrawColorsRequest ParseColors(JsonElement root)
    {
        var assignments = new List<DrawColorAssignment>();
        if (root.ValueKind == JsonValueKind.Array)
        {
            ReadColorArray(root, assignments);
        }
        else if (root.ValueKind == JsonValueKind.Object)
        {
            var wrapper = GetProperty(root, "teams", "colors", "assignments", "teamColors", "itens", "items");
            if (wrapper is { } wrapped)
            {
                if (wrapped.ValueKind == JsonValueKind.Array) ReadColorArray(wrapped, assignments);
                else if (wrapped.ValueKind == JsonValueKind.Object) ReadColorMap(wrapped, assignments);
                else throw new DomainException("Lista de cores inválida.");
            }
            else if (HasAnyProperty(root, "teamId", "matchTeamId", "drawTeamId", "id", "teamName", "name", "nome", "sortOrder", "order", "index", "ordem", "color", "cor"))
            {
                assignments.Add(ReadColorItem(root, null));
            }
            else
            {
                ReadColorMap(root, assignments);
            }
        }
        else
        {
            throw new DomainException("Lista de cores inválida.");
        }
        return new UpdateDrawColorsRequest(assignments);
    }

    private static void ReadColorArray(JsonElement array, List<DrawColorAssignment> assignments)
    {
        var index = 0;
        foreach (var item in array.EnumerateArray())
        {
            if (item.ValueKind == JsonValueKind.Object)
            {
                assignments.Add(ReadColorItem(item, index));
            }
            else if (item.ValueKind == JsonValueKind.String || item.ValueKind == JsonValueKind.Null)
            {
                assignments.Add(new DrawColorAssignment(null, null, index, item.ValueKind == JsonValueKind.Null ? null : item.GetString()));
            }
            else
            {
                throw new DomainException("Item de cor inválido.");
            }
            index++;
        }
    }

    private static DrawColorAssignment ReadColorItem(JsonElement item, int? fallbackOrder)
    {
        var teamId = ParseOptionalGuid(item, "teamId", "matchTeamId", "drawTeamId", "id");
        var teamName = ReadOptionalString(item, "teamName", "name", "nome");
        var sortOrder = ParseOptionalInt(item, "sortOrder", "order", "index", "ordem") ?? fallbackOrder;
        var color = ReadRequiredNullableString(item, "color", "cor");
        return new DrawColorAssignment(teamId, teamName, sortOrder, color);
    }

    private static void ReadColorMap(JsonElement map, List<DrawColorAssignment> assignments)
    {
        foreach (var prop in map.EnumerateObject())
        {
            string? color;
            if (prop.Value.ValueKind == JsonValueKind.Null) color = null;
            else if (prop.Value.ValueKind == JsonValueKind.String) color = prop.Value.GetString();
            else throw new DomainException("Mapa de cores inválido.");

            if (Guid.TryParse(prop.Name, out var teamId))
                assignments.Add(new DrawColorAssignment(teamId, null, null, color));
            else if (int.TryParse(prop.Name, out var order))
                assignments.Add(new DrawColorAssignment(null, null, order, color));
            else
                assignments.Add(new DrawColorAssignment(null, prop.Name, null, color));
        }
    }

    public static UpdateTeamColorsRequest ParseTeamColors(JsonElement root)
    {
        if (root.ValueKind == JsonValueKind.Array)
            return new UpdateTeamColorsRequest(ReadStringList(root));
        if (root.ValueKind == JsonValueKind.Object)
        {
            var value = GetProperty(root, "activeColors", "activeTeamColors", "colors", "teamColors", "coresAtivas");
            if (value is null)
                throw new DomainException("Informe as cores ativas do grupo.");
            if (value.Value.ValueKind == JsonValueKind.Null)
                return new UpdateTeamColorsRequest(null);
            if (value.Value.ValueKind != JsonValueKind.Array)
                throw new DomainException("Lista de cores ativas inválida.");
            return new UpdateTeamColorsRequest(ReadStringList(value.Value));
        }
        throw new DomainException("Lista de cores ativas inválida.");
    }

    private static IReadOnlyList<string> ReadStringList(JsonElement array)
    {
        var result = new List<string>();
        foreach (var item in array.EnumerateArray())
        {
            if (item.ValueKind != JsonValueKind.String)
                throw new DomainException("As cores ativas devem ser 3 cores distintas do catálogo.");
            result.Add(item.GetString()!);
        }
        return result;
    }

    private static TeamRole ReadRole(JsonElement member)
    {
        var role = GetProperty(member, "role", "funcao", "posicao");
        if (role is null || role.Value.ValueKind is JsonValueKind.Null or JsonValueKind.Undefined)
            return TeamRole.Line;
        if (role.Value.ValueKind == JsonValueKind.String)
        {
            var text = role.Value.GetString()?.Trim();
            if (string.IsNullOrEmpty(text)) return TeamRole.Line;
            if (Enum.TryParse<TeamRole>(text, ignoreCase: true, out var parsed) && Enum.IsDefined(parsed))
                return parsed;
            return text.ToLowerInvariant() switch
            {
                "goleiro" or "gk" => TeamRole.Goalkeeper,
                "linha" or "field" => TeamRole.Line,
                _ => throw new DomainException("Função inválida no time: use Goalkeeper ou Line.")
            };
        }
        if (role.Value.ValueKind == JsonValueKind.Number && role.Value.TryGetInt32(out var number) && Enum.IsDefined((TeamRole)number))
            return (TeamRole)number;
        throw new DomainException("Função inválida no time: use Goalkeeper ou Line.");
    }

    private static bool HasAnyProperty(JsonElement element, params string[] names)
    {
        if (element.ValueKind != JsonValueKind.Object) return false;
        foreach (var prop in element.EnumerateObject())
            foreach (var name in names)
                if (string.Equals(prop.Name, name, StringComparison.OrdinalIgnoreCase))
                    return true;
        return false;
    }

    private static JsonElement? GetProperty(JsonElement element, params string[] names)
    {
        if (element.ValueKind != JsonValueKind.Object) return null;
        JsonElement? found = null;
        string? foundName = null;
        foreach (var prop in element.EnumerateObject())
        {
            foreach (var name in names)
            {
                if (!string.Equals(prop.Name, name, StringComparison.OrdinalIgnoreCase)) continue;
                if (found is not null)
                    throw new DomainException($"Informe apenas um dos campos equivalentes: {foundName}, {prop.Name}.");
                found = prop.Value;
                foundName = prop.Name;
                break;
            }
        }
        return found;
    }

    private static string? ReadRequiredNullableString(JsonElement element, params string[] names)
    {
        var value = GetProperty(element, names);
        if (value is null)
            throw new DomainException($"Informe o campo {string.Join("/", names)} no item de cor.");
        if (value.Value.ValueKind is JsonValueKind.Null or JsonValueKind.Undefined)
            return null;
        if (value.Value.ValueKind != JsonValueKind.String)
            throw new DomainException($"Campo {names[0]} inválido.");
        return value.Value.GetString();
    }

    private static string? ReadOptionalString(JsonElement element, params string[] names)
    {
        var value = GetProperty(element, names);
        if (value is null || value.Value.ValueKind is JsonValueKind.Null or JsonValueKind.Undefined)
            return null;
        if (value.Value.ValueKind != JsonValueKind.String)
            throw new DomainException($"Campo {names[0]} inválido.");
        return value.Value.GetString();
    }

    private static Guid? ParseOptionalGuid(JsonElement element, params string[] names)
    {
        var text = ReadOptionalString(element, names);
        if (string.IsNullOrWhiteSpace(text)) return null;
        if (!Guid.TryParse(text, out var id))
            throw new DomainException($"Campo {names[0]} inválido.");
        return id;
    }

    private static int? ParseOptionalInt(JsonElement element, params string[] names)
    {
        var value = GetProperty(element, names);
        if (value is null || value.Value.ValueKind is JsonValueKind.Null or JsonValueKind.Undefined)
            return null;
        if (value.Value.ValueKind == JsonValueKind.Number && value.Value.TryGetInt32(out var number))
            return number;
        if (value.Value.ValueKind == JsonValueKind.String && int.TryParse(value.Value.GetString(), out var parsed))
            return parsed;
        throw new DomainException($"Campo {names[0]} inválido.");
    }
}

[ApiController]
[Authorize]
[Route("api/matches/{matchId:guid}/result")]
public sealed class ResultsController : ControllerBase
{
    private readonly IResultService _results;
    private readonly IRoundResultService _rounds;

    public ResultsController(IResultService results, IRoundResultService rounds)
    {
        _results = results;
        _rounds = rounds;
    }

    [HttpGet]
    public async Task<ActionResult> Get(Guid matchId, CancellationToken ct)
    {
        var r = await _results.GetAsync(User.GetUserId(), matchId, ct);
        return r is null ? NotFound() : Ok(r);
    }

    /// <summary>Fechamento antigo (placar A/B), mantido para sorteios antigos.</summary>
    [HttpPost("close")]
    public async Task<ActionResult> Close(Guid matchId, [FromBody] CloseMatchRequest body, CancellationToken ct)
        => Ok(await _results.CloseAsync(User.GetUserId(), matchId, body, ct));

    /// <summary>Súmula de três cores: vigente ou revisão anterior (?revision=N, só admin). Legado A/B vem com isLegacy.</summary>
    [HttpGet("round")]
    public async Task<ActionResult> GetRound(Guid matchId, [FromQuery] int? revision, CancellationToken ct)
    {
        var r = await _rounds.GetRoundAsync(User.GetUserId(), matchId, revision, ct);
        return r is null ? NotFound() : Ok(r);
    }

    [HttpPost("round")]
    public async Task<ActionResult> CloseRound(Guid matchId, [FromBody] RoundSheetRequest body, CancellationToken ct)
        => Ok(await _rounds.CloseRoundAsync(User.GetUserId(), matchId, body, ct));

    /// <summary>Correção auditada: exige motivo e cria nova revisão (a anterior continua consultável).</summary>
    [HttpPut("round")]
    public async Task<ActionResult> CorrectRound(Guid matchId, [FromBody] RoundSheetRequest body, CancellationToken ct)
        => Ok(await _rounds.CorrectRoundAsync(User.GetUserId(), matchId, body, ct));
}

[ApiController]
[Authorize]
public sealed class RegistrationScheduleController(IRegistrationScheduleService schedule) : ControllerBase
{
    [HttpGet("api/groups/{groupId:guid}/registration-schedule")]
    public async Task<ActionResult<RegistrationScheduleDto>> Get(Guid groupId, CancellationToken ct)
        => Ok(await schedule.GetAsync(User.GetUserId(), groupId, ct));

    [HttpPut("api/groups/{groupId:guid}/registration-schedule")]
    public async Task<ActionResult<RegistrationScheduleDto>> Put(Guid groupId, [FromBody] UpdateRegistrationScheduleRequest request, CancellationToken ct)
        => Ok(await schedule.UpdateAsync(User.GetUserId(), groupId, request, ct));

    [HttpPost("api/matches/{matchId:guid}/open-now")]
    public async Task<ActionResult<MatchDetailDto>> OpenNow(Guid matchId, [FromBody] OpenNowRequest? request, CancellationToken ct)
        => Ok(await schedule.OpenNowAsync(User.GetUserId(), matchId, request ?? new OpenNowRequest(null, null), ct));
}

[ApiController]
[Authorize]
[Route("api/groups/{groupId:guid}/season")]
public sealed class SeasonController : ControllerBase
{
    private readonly IRoundResultService _rounds;
    public SeasonController(IRoundResultService rounds) => _rounds = rounds;

    /// <summary>Artilharia do mês/ano (data local do jogo), vitórias por cor, jogadores e rodadas.</summary>
    [HttpGet]
    public async Task<ActionResult> Get(Guid groupId, [FromQuery] int? year, [FromQuery] int? month, CancellationToken ct, [FromQuery] bool all = false)
        => Ok(await _rounds.GetSeasonAsync(User.GetUserId(), groupId, year, month, ct, all));
}

[ApiController]
[Authorize]
[Route("api/groups/{groupId:guid}/rankings")]
public sealed class RankingsController : ControllerBase
{
    private readonly IStatsService _stats;
    public RankingsController(IStatsService stats) => _stats = stats;

    [HttpGet]
    public async Task<ActionResult> Get(Guid groupId, [FromQuery] string sortBy = "wins", CancellationToken ct = default)
        => Ok(await _stats.GetRankingsAsync(User.GetUserId(), groupId, sortBy, ct));
}

[ApiController]
[Authorize]
[Route("api/players")]
public sealed class PlayersController : ControllerBase
{
    private readonly IStatsService _stats;
    public PlayersController(IStatsService stats) => _stats = stats;

    [HttpGet("{playerProfileId:guid}/history")]
    public async Task<ActionResult> History(Guid playerProfileId, CancellationToken ct)
    {
        var h = await _stats.GetPlayerHistoryAsync(User.GetUserId(), playerProfileId, ct);
        return h is null ? NotFound() : Ok(h);
    }
}
[ApiController]
[Authorize]
[Route("api/matches/{matchId:guid}/live")]
public sealed class LiveMatchController : ControllerBase
{
    private readonly IRoundResultService _rounds;
    public LiveMatchController(IRoundResultService rounds) => _rounds = rounds;

    [HttpGet]
    public async Task<ActionResult<LiveDayDto>> Get(Guid matchId, CancellationToken ct)
    {
        var live = await _rounds.GetLiveAsync(User.GetUserId(), matchId, ct);
        return live is null ? NotFound() : Ok(live);
    }

    [HttpPost("games")]
    public async Task<ActionResult<LiveDayDto>> StartOrInsertGame(Guid matchId, [FromBody] StartLiveGameRequest body, CancellationToken ct)
    {
        var live = await _rounds.StartOrInsertLiveGameAsync(User.GetUserId(), matchId, body, ct);
        return StatusCode(StatusCodes.Status201Created, live);
    }

    [HttpPost("games/{gameId:guid}/goals")]
    public async Task<ActionResult<LiveDayDto>> AddGoal(Guid matchId, Guid gameId, [FromBody] AddLiveGoalRequest body, CancellationToken ct)
        => Ok(await _rounds.AddLiveGoalAsync(User.GetUserId(), matchId, gameId, body, ct));

    [HttpDelete("games/{gameId:guid}/goals/{goalId:guid}")]
    public async Task<ActionResult<LiveDayDto>> RemoveGoal(Guid matchId, Guid gameId, Guid goalId, [FromQuery] int expectedVersion, CancellationToken ct)
        => Ok(await _rounds.RemoveLiveGoalAsync(User.GetUserId(), matchId, gameId, goalId, expectedVersion, ct));

    [HttpPost("games/{gameId:guid}/finish")]
    public async Task<ActionResult<LiveDayDto>> FinishGame(Guid matchId, Guid gameId, [FromBody] FinishLiveGameRequest body, CancellationToken ct)
        => Ok(await _rounds.FinishLiveGameAsync(User.GetUserId(), matchId, gameId, body, ct));

    [HttpPut("games/{gameId:guid}")]
    public async Task<ActionResult<LiveDayDto>> UpdateGame(Guid matchId, Guid gameId, [FromBody] UpdateLiveGameRequest body, CancellationToken ct)
        => Ok(await _rounds.UpdateLiveGameAsync(User.GetUserId(), matchId, gameId, body, ct));

    [HttpDelete("games/{gameId:guid}")]
    public async Task<ActionResult<LiveDayDto>> DeleteGame(Guid matchId, Guid gameId, [FromQuery] int expectedVersion, CancellationToken ct)
        => Ok(await _rounds.DeleteLiveGameAsync(User.GetUserId(), matchId, gameId, expectedVersion, ct));

    [HttpPut("presence")]
    public async Task<ActionResult<LiveDayDto>> UpdatePresence(Guid matchId, [FromBody] UpdateLivePresenceRequest body, CancellationToken ct)
        => Ok(await _rounds.UpdateLivePresenceAsync(User.GetUserId(), matchId, body, ct));
}
