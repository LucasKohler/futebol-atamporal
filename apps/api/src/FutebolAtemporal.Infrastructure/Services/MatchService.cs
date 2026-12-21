using FutebolAtemporal.Application.Notifications;
using FutebolAtemporal.Application.Matches;
using FutebolAtemporal.Domain.Entities;
using FutebolAtemporal.Domain.Enums;
using FutebolAtemporal.Domain.Exceptions;
using FutebolAtemporal.Domain.Services;
using FutebolAtemporal.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace FutebolAtemporal.Infrastructure.Services;

public sealed class MatchService : IMatchService
{
    /// <summary>
    /// Prazo próprio do pós-commit (materialização da ocorrência e reconciliação do job). A alteração já foi
    /// confirmada e o sinal de recuperação não pode ser descartado junto com a conexão do cliente.
    /// </summary>
    private static readonly TimeSpan PostCommitTimeout = TimeSpan.FromSeconds(30);

    private readonly AppDbContext _db;
    private readonly INotificationTriggerService? _notifications;

    private readonly TimeProvider _clock;
    private readonly IRegistrationScheduleService? _schedule;
    private readonly IRegistrationScheduleSchedulerSynchronizer? _schedulerSync;

    public MatchService(
        AppDbContext db,
        TimeProvider clock,
        INotificationTriggerService? notifications = null,
        IRegistrationScheduleService? schedule = null,
        IRegistrationScheduleSchedulerSynchronizer? schedulerSync = null)
    {
        _db = db;
        _clock = clock;
        _notifications = notifications;
        _schedule = schedule;
        _schedulerSync = schedulerSync;
    }

    public async Task<MatchDto> CreateAsync(Guid userId, CreateMatchRequest request, CancellationToken ct = default)
    {
        await AccessHelper.RequireMemberAsync(_db, userId, request.GroupId, ct, adminOnly: true);
        var settingsJson = await _db.FootballGroups.AsNoTracking()
            .Where(g => g.Id == request.GroupId).Select(g => g.SettingsJson)
            .FirstOrDefaultAsync(ct);
        var settings = GroupSettings.Parse(settingsJson);
        var playerLimit = request.PlayerLimit ?? settings.DefaultPlayerLimit;
        var goalkeeperLimit = request.GoalkeeperLimit ?? settings.DefaultGoalkeeperLimit;
        if (playerLimit < 2)
            throw new DomainException("Limite de jogadores deve ser pelo menos 2.");
        if (goalkeeperLimit < 1)
            throw new DomainException("Limite de goleiros deve ser pelo menos 1.");

        var match = new Match
        {
            Id = Guid.NewGuid(),
            GroupId = request.GroupId,
            Title = request.Title,
            StartsAt = request.StartsAt,
            Location = request.Location.Trim(),
            PlayerLimit = playerLimit,
            GoalkeeperLimit = goalkeeperLimit,
            Status = request.OpenRegistrations ? MatchStatus.RegistrationOpen : MatchStatus.Draft
        };
        _db.Matches.Add(match);
        if (request.OpenRegistrations && _notifications is not null)
            await _notifications.EnqueueMatchOpenAsync(match.GroupId, match.Id, userId, ct);
        await _db.SaveChangesAsync(ct);
        if (request.OpenRegistrations) _notifications?.SignalDispatcher();

        // deploy-custo-zero: uma partida criada à mão (sem data da agenda) também bloqueia a materialização
        // da ocorrência seguinte, então o job precisa acompanhar imediatamente — pausando se for o caso.
        await RunPostCommitAsync(nextGroupId: null);
        return ToDto(match, 0, 0, 0, 0);
    }

    public async Task<MatchDto> UpdateAsync(Guid userId, Guid matchId, UpdateMatchRequest request, CancellationToken ct = default)
    {
        var match = await _db.Matches.FirstOrDefaultAsync(m => m.Id == matchId, ct)
            ?? throw new DomainException("Partida não encontrada.");
        await AccessHelper.RequireAdminForMatchAsync(_db, userId, match, ct);
        if (match.Status is MatchStatus.Completed or MatchStatus.Cancelled)
            throw new DomainException("Partida encerrada não pode ser editada.");

        if (request.PlayerLimit is < 2)
            throw new DomainException("Limite de jogadores deve ser pelo menos 2.");
        if (request.GoalkeeperLimit is < 1)
            throw new DomainException("Limite de goleiros deve ser pelo menos 1.");
        var playerLimit = request.PlayerLimit ?? match.PlayerLimit;
        var goalkeeperLimit = request.GoalkeeperLimit ?? match.GoalkeeperLimit;
        // Elenco congelado depois do início: título, local e observações podem mudar; os limites não (promoveriam da fila).
        if (RegistrationPolicy.IsLineupFrozen(match.Status) &&
            (playerLimit != match.PlayerLimit || goalkeeperLimit != match.GoalkeeperLimit))
            throw new DomainException("A partida já começou: o limite de jogadores não pode mais mudar, para preservar o elenco.");

        var regs = await _db.MatchRegistrations.Where(r => r.MatchId == matchId).ToListAsync(ct);
        var confirmed = regs.Count(r => r.Status == RegistrationStatus.Confirmed && r.Slot == TeamRole.Line);
        if (playerLimit < confirmed)
            throw new DomainException($"Há {confirmed} confirmados. Remova inscrições antes de reduzir o limite para {playerLimit}.");
        var goalkeeperConfirmed = regs.Count(r => r.Status == RegistrationStatus.Confirmed && r.Slot == TeamRole.Goalkeeper);
        if (goalkeeperLimit < goalkeeperConfirmed)
            throw new DomainException($"Há {goalkeeperConfirmed} goleiros confirmados. Remova inscrições antes de reduzir o limite para {goalkeeperLimit}.");

        RegistrationWindowPolicy.Validate(match.MonthlyRegistrationOpensAt, match.CasualRegistrationOpensAt, request.StartsAt);
        var capacityIncreased = playerLimit > match.PlayerLimit;
        var goalkeeperCapacityIncreased = goalkeeperLimit > match.GoalkeeperLimit;
        match.Title = request.Title;
        match.StartsAt = request.StartsAt;
        match.Location = request.Location.Trim();
        match.PlayerLimit = playerLimit;
        match.GoalkeeperLimit = goalkeeperLimit;
        match.Notes = request.Notes;
        match.UpdatedAt = _clock.GetUtcNow();
        // Limite maior promove a fila do respectivo slot na ordem publicada.
        var promoted = new List<MatchRegistration>();
        if (capacityIncreased)
            promoted.AddRange(WaitlistLogic.Rebalance(regs, match.PlayerLimit, match.UpdatedAt.Value, TeamRole.Line));
        if (goalkeeperCapacityIncreased)
            promoted.AddRange(WaitlistLogic.Rebalance(regs, match.GoalkeeperLimit, match.UpdatedAt.Value, TeamRole.Goalkeeper));
        // Promoção por aumento de limite depois do sorteio invalida a escalação confirmada.
        await DrawRosterGuard.InvalidateIfRosterChangedAsync(
            _db, match, regs.Where(r => r.Status == RegistrationStatus.Confirmed).Select(r => (r.PlayerProfileId, r.Slot)), ct);
        match.Version++;
        if (promoted.Count > 0 && _notifications is not null)
            await _notifications.EnqueueWaitlistPromotedAsync(match.GroupId, match.Id, promoted.Select(p => (p.Id, p.PlayerProfileId, p.ConfirmedAt ?? match.UpdatedAt!.Value)).ToList(), ct);
        await _db.SaveChangesAsync(ct);
        if (promoted.Count > 0) _notifications?.SignalDispatcher();
        return await ToDtoAsync(match, ct);
    }

    public async Task<MatchDto> TransitionAsync(Guid userId, Guid matchId, MatchStatus target, CancellationToken ct = default)
    {
        var match = await _db.Matches.FirstOrDefaultAsync(m => m.Id == matchId, ct)
            ?? throw new DomainException("Partida não encontrada.");
        await AccessHelper.RequireAdminForMatchAsync(_db, userId, match, ct);
        MatchTransitions.EnsureTransition(match.Status, target);
        match.Status = target;
        match.UpdatedAt = _clock.GetUtcNow();
        match.Version++;
        if (target == MatchStatus.RegistrationOpen && _notifications is not null)
            await _notifications.EnqueueMatchOpenAsync(match.GroupId, match.Id, userId, ct);
        await _db.SaveChangesAsync(ct);
        if (target == MatchStatus.RegistrationOpen) _notifications?.SignalDispatcher();

        // deploy-custo-zero: terminar/cancelar libera a ocorrência seguinte; abrir inscrições torna as
        // janelas da partida elegíveis e o fechamento (sorteio) também muda o alvo do job. O job precisa
        // acompanhar imediatamente, sem esperar o próximo ciclo, com prazo próprio depois do commit.
        var releasesNextMatch = target is MatchStatus.Completed or MatchStatus.Cancelled;
        var changesEligibility = target is MatchStatus.Completed or MatchStatus.Cancelled
            or MatchStatus.RegistrationClosed or MatchStatus.RegistrationOpen;
        if (changesEligibility)
            await RunPostCommitAsync(releasesNextMatch ? match.GroupId : null);

        return await ToDtoAsync(match, ct);
    }

    /// <summary>
    /// Pós-commit com prazo interno: materializa a ocorrência seguinte (quando a alteração libera a vaga) e
    /// reconcilia o job único. Cada etapa tem o próprio prazo e não herda o <c>ct</c> da requisição. Se a
    /// materialização falhar ou esgotar o prazo, a reconciliação ainda é tentada — a pendência é gravada
    /// antes do I/O pelo sincronizador — para que o job seja rearmado/pausado o quanto antes.
    /// </summary>
    private async Task RunPostCommitAsync(Guid? nextGroupId)
    {
        try
        {
            if (nextGroupId is { } groupId && _schedule is not null)
            {
                using var materialize = new CancellationTokenSource(PostCommitTimeout);
                try
                {
                    await _schedule.EnsureNextMatchAsync(groupId, materialize.Token);
                }
                catch (OperationCanceledException)
                {
                    // O próximo ciclo materializa a ocorrência; o rearme abaixo não pode ser pulado.
                }
            }
        }
        finally
        {
            if (_schedulerSync is not null)
            {
                using var reconcile = new CancellationTokenSource(PostCommitTimeout);
                try
                {
                    await _schedulerSync.ReconcileAsync(reconcile.Token);
                }
                catch (OperationCanceledException)
                {
                    // A pendência já ficou durável antes do I/O; o contrato da agenda expõe o código.
                }
            }
        }
    }

    public async Task<MatchDetailDto?> GetAsync(Guid userId, Guid matchId, CancellationToken ct = default)
    {
        var match = await _db.Matches.AsNoTracking().FirstOrDefaultAsync(m => m.Id == matchId, ct);
        if (match is null) return null;
        await AccessHelper.RequireMemberAsync(_db, userId, match.GroupId, ct);
        return await BuildDetailAsync(userId, match, ct);
    }

    public async Task<MatchDetailDto?> GetUpcomingAsync(Guid userId, Guid groupId, CancellationToken ct = default)
    {
        await AccessHelper.RequireMemberAsync(_db, userId, groupId, ct);
        // registration-openings: com a agenda ativa, a próxima partida nasce na primeira leitura (idempotente).
        if (_schedule is not null) await _schedule.EnsureNextMatchAsync(groupId, ct);
        var now = _clock.GetUtcNow();
        var candidates = await _db.Matches.AsNoTracking()
            .Where(m => m.GroupId == groupId && m.Status != MatchStatus.Cancelled && m.Status != MatchStatus.Completed)
            .ToListAsync(ct);
        var match = MatchSelection.Upcoming(candidates, now);

        if (match is null) return null;
        return await BuildDetailAsync(userId, match, ct);
    }

    public async Task<IReadOnlyList<MatchDto>> ListAsync(Guid userId, Guid groupId, CancellationToken ct = default)
    {
        await AccessHelper.RequireMemberAsync(_db, userId, groupId, ct);
        var matches = await _db.Matches.AsNoTracking()
            .Where(m => m.GroupId == groupId)
            .ToListAsync(ct);
        matches = matches.OrderByDescending(m => m.StartsAt).Take(50).ToList();

        var result = new List<MatchDto>();
        foreach (var m in matches)
            result.Add(await ToDtoAsync(m, ct));
        return result;
    }

    private async Task<MatchDetailDto> BuildDetailAsync(Guid userId, Match match, CancellationToken ct)
    {
        var regs = await _db.MatchRegistrations.AsNoTracking()
            .Where(r => r.MatchId == match.Id &&
                        (r.Status == RegistrationStatus.Confirmed || r.Status == RegistrationStatus.Waitlisted))
            .ToListAsync(ct);

        var names = await AccessHelper.DisplayNamesForProfilesAsync(_db, regs.Select(r => r.PlayerProfileId), ct);
        // Notas são dado administrativo: jogador comum recebe a lista sem elas.
        var isAdmin = await _db.GroupMemberships.AsNoTracking().AnyAsync(
            m => m.UserId == userId && m.GroupId == match.GroupId
                 && m.Status == MembershipStatus.Active && m.Role == GroupRole.Admin, ct);
        var profileIds = regs.Select(r => r.PlayerProfileId).ToList();
        var profiles = await _db.PlayerProfiles.AsNoTracking()
            .Where(p => profileIds.Contains(p.Id))
            .Select(p => new { p.Id, p.SkillRating, p.CanPlayGoalkeeper, p.PrimaryRole, p.GoalkeeperRating })
            .ToDictionaryAsync(p => p.Id, ct);

        RegistrationPlayerDto Map(MatchRegistration r)
        {
            var player = profiles.GetValueOrDefault(r.PlayerProfileId);
            return new RegistrationPlayerDto(
                r.Id, r.PlayerProfileId, names.GetValueOrDefault(r.PlayerProfileId, "Jogador"),
                r.Status.ToString(), r.PriorityClass.ToString(), r.WaitlistPosition,
                isAdmin ? player?.SkillRating : null,
                r.Status == RegistrationStatus.Confirmed ? r.ConfirmedAt ?? r.CreatedAt
                    : r.Status == RegistrationStatus.Waitlisted ? r.WaitlistedAt ?? r.CreatedAt : null,
                player?.CanPlayGoalkeeper ?? false,
                (player?.PrimaryRole ?? TeamRole.Line).ToString(),
                isAdmin ? player?.GoalkeeperRating : null,
                r.Slot.ToString());
        }

        // Ordem persistida: confirmados por momento da confirmação; cada fila pela posição publicada no seu slot.
        var confirmed = regs.Where(r => r.Status == RegistrationStatus.Confirmed && r.Slot == TeamRole.Line)
            .OrderBy(r => r.ConfirmedAt?.UtcTicks ?? 0).ThenBy(r => r.CreatedAt).ThenBy(r => r.Id).Select(Map).ToList();
        var goalkeeperConfirmed = regs.Where(r => r.Status == RegistrationStatus.Confirmed && r.Slot == TeamRole.Goalkeeper)
            .OrderBy(r => r.ConfirmedAt?.UtcTicks ?? 0).ThenBy(r => r.CreatedAt).ThenBy(r => r.Id).Select(Map).ToList();
        var waitlist = WaitlistLogic.QueueOrder(regs, TeamRole.Line).Select(Map).ToList();
        var goalkeeperWaitlist = WaitlistLogic.QueueOrder(regs, TeamRole.Goalkeeper).Select(Map).ToList();

        var profile = await _db.PlayerProfiles.AsNoTracking().FirstAsync(p => p.UserId == userId, ct);
        var mine = regs.FirstOrDefault(r => r.PlayerProfileId == profile.Id);
        var group = await _db.FootballGroups.AsNoTracking().Where(g => g.Id == match.GroupId)
            .Select(g => new { g.TimeZoneId, g.SettingsJson }).SingleAsync(ct);
        var groupTimeZoneId = group.TimeZoneId;
        var now = _clock.GetUtcNow();
        var monthly = await RegistrationEligibility.IsMonthlyAsync(_db, match.GroupId, profile.Id, now, ct);
        var opensAt = RegistrationWindowPolicy.OpensAt(match, monthly);
        var early = RegistrationWindowPolicy.IsEarly(opensAt, now);
        var open = match.Status == MatchStatus.RegistrationOpen;
        var bypass = open && early && isAdmin;
        var reason = !open ? "STATUS_CLOSED" : bypass ? "ADMIN_EARLY_ACCESS" : !early ? null
            : match.MonthlyRegistrationOpensAt <= now ? "CASUAL_WINDOW_NOT_OPEN" : "WINDOW_NOT_OPEN_YET";
        var windows = new RegistrationWindowsDto(
            match.MonthlyRegistrationOpensAt.HasValue, match.MonthlyRegistrationOpensAt, match.CasualRegistrationOpensAt,
            now, monthly ? "Monthly" : "Casual", bypass, open && (!early || bypass), opensAt, reason);

        return new MatchDetailDto(
            ToDto(match, confirmed.Count, waitlist.Count, goalkeeperConfirmed.Count, goalkeeperWaitlist.Count),
            mine?.Status.ToString(),
            mine?.WaitlistPosition,
            confirmed,
            waitlist,
            match.Version,
            groupTimeZoneId,
            windows,
            LeaveFinePreview(match, mine, group.SettingsJson, groupTimeZoneId, now),
            goalkeeperConfirmed,
            goalkeeperWaitlist,
            mine?.Slot.ToString(),
            profile.CanPlayGoalkeeper,
            profile.PrimaryRole.ToString());
    }

    /// <summary>cancellation-fine: quanto o jogador logado pagaria de multa se saísse agora.</summary>
    private static decimal? LeaveFinePreview(Match match, MatchRegistration? mine, string settingsJson, string timeZoneId, DateTimeOffset now)
    {
        if (mine is null) return null;
        TimeZoneInfo tz;
        try { tz = TimeZoneInfo.FindSystemTimeZoneById(timeZoneId); }
        catch (TimeZoneNotFoundException) { tz = TimeZoneInfo.Utc; }
        return CancellationFinePolicy.FineFor(GroupSettings.Parse(settingsJson).CancellationFine, tz, match.StartsAt, match.Status,
            mine.Status, selfLeave: true, now);
    }

    private async Task<MatchDto> ToDtoAsync(Match match, CancellationToken ct)
    {
        var regs = await _db.MatchRegistrations.AsNoTracking()
            .Where(r => r.MatchId == match.Id &&
                        (r.Status == RegistrationStatus.Confirmed || r.Status == RegistrationStatus.Waitlisted))
            .Select(r => new { r.Status, r.Slot })
            .ToListAsync(ct);
        var confirmed = regs.Count(r => r.Status == RegistrationStatus.Confirmed && r.Slot == TeamRole.Line);
        var wait = regs.Count(r => r.Status == RegistrationStatus.Waitlisted && r.Slot == TeamRole.Line);
        var gkConfirmed = regs.Count(r => r.Status == RegistrationStatus.Confirmed && r.Slot == TeamRole.Goalkeeper);
        var gkWait = regs.Count(r => r.Status == RegistrationStatus.Waitlisted && r.Slot == TeamRole.Goalkeeper);
        return ToDto(match, confirmed, wait, gkConfirmed, gkWait);
    }

    private static MatchDto ToDto(Match match, int confirmed, int wait, int goalkeeperConfirmed, int goalkeeperWait) => new(
        match.Id, match.GroupId, match.Title, match.StartsAt, match.Location, match.PlayerLimit,
        match.Status.ToString(), match.Notes, confirmed, wait, Math.Max(0, match.PlayerLimit - confirmed),
        match.GoalkeeperLimit, goalkeeperConfirmed, goalkeeperWait,
        Math.Max(0, match.GoalkeeperLimit - goalkeeperConfirmed));
}
