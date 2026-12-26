using FutebolAtemporal.Application.Notifications;
using System.Text.Json;
using FutebolAtemporal.Application.Draws;
using FutebolAtemporal.Domain.Entities;
using FutebolAtemporal.Domain.Enums;
using FutebolAtemporal.Domain.Exceptions;
using FutebolAtemporal.Domain.Services;
using FutebolAtemporal.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace FutebolAtemporal.Infrastructure.Services;

public sealed class DrawService : IDrawService
{
    private const int MaxSeedLength = 80;

    /// <summary>Prazo próprio da reconciliação depois do commit, independente do cancelamento do cliente.</summary>
    private static readonly TimeSpan PostCommitTimeout = TimeSpan.FromSeconds(30);

    private readonly AppDbContext _db;
    private readonly INotificationTriggerService? _notifications;
    private readonly IRegistrationScheduleSchedulerSynchronizer? _schedulerSync;

    public DrawService(
        AppDbContext db,
        INotificationTriggerService? notifications = null,
        IRegistrationScheduleSchedulerSynchronizer? schedulerSync = null)
    {
        _db = db;
        _notifications = notifications;
        _schedulerSync = schedulerSync;
    }

    public async Task<DrawDto> CreateDrawAsync(Guid userId, Guid matchId, string? seed, CancellationToken ct = default)
    {
        var match = await _db.Matches.FirstOrDefaultAsync(m => m.Id == matchId, ct)
            ?? throw new DomainException("Partida não encontrada.");
        await AccessHelper.RequireAdminForMatchAsync(_db, userId, match, ct);
        DrawRosterGuard.EnsureEditable(match);
        if (seed is { Length: > MaxSeedLength })
            throw new DomainException($"A semente deve ter no máximo {MaxSeedLength} caracteres.");

        var confirmedRegistrations = await _db.MatchRegistrations
            .Where(r => r.MatchId == matchId && r.Status == RegistrationStatus.Confirmed)
            .Select(r => new { r.PlayerProfileId, r.Slot })
            .ToListAsync(ct);
        var confirmed = confirmedRegistrations.Select(r => r.PlayerProfileId).ToList();
        var slots = confirmedRegistrations.ToDictionary(r => r.PlayerProfileId, r => r.Slot);

        var profiles = await _db.PlayerProfiles.Where(p => confirmed.Contains(p.Id)).ToListAsync(ct);
        var names = await AccessHelper.DisplayNamesForProfilesAsync(_db, confirmed, ct);
        var candidates = profiles.Select(p => new DrawCandidate(
            p.Id, names.GetValueOrDefault(p.Id, "Jogador"), p.SkillRating, p.CanPlayGoalkeeper, p.GoalkeeperRating,
            slots.GetValueOrDefault(p.Id, TeamRole.Line))).ToList();

        var result = ThreeColorDraw.Draw(candidates, seed, ThreeColorDraw.TeamNames);

        var previous = await _db.TeamDraws.Where(d => d.MatchId == matchId && d.Status != TeamDrawStatus.Superseded).ToListAsync(ct);
        foreach (var p in previous)
            p.Status = TeamDrawStatus.Superseded;

        var draw = new TeamDraw
        {
            Id = Guid.NewGuid(),
            MatchId = matchId,
            Seed = result.Seed,
            Status = TeamDrawStatus.Draft,
            TeamCount = result.Teams.Count,
            AlgorithmVersion = result.AlgorithmVersion,
            CreatedByUserId = userId
        };

        foreach (var team in result.Teams)
        {
            var mt = new MatchTeam { Id = Guid.NewGuid(), TeamDrawId = draw.Id, Name = team.Color, Color = null, SortOrder = team.SortOrder };
            foreach (var member in team.Members)
            {
                mt.Members.Add(new MatchTeamMember
                {
                    Id = Guid.NewGuid(),
                    MatchTeamId = mt.Id,
                    PlayerProfileId = member.PlayerProfileId,
                    Role = member.Role,
                    SkillRatingSnapshot = member.LineRating,
                    CanPlayGoalkeeperSnapshot = member.CanPlayGoalkeeper,
                    GoalkeeperRatingSnapshot = member.GoalkeeperRating
                });
            }
            draw.Teams.Add(mt);
        }
        foreach (var pair in BuildGoalkeeperPairs(draw.Id, result.RotatingGoalkeepers))
            draw.Teams.Add(pair);

        _db.TeamDraws.Add(draw);
        // A prévia nova ainda não vale: a lista fica encerrada aguardando confirmação. Só o fechamento de
        // uma partida com inscrições abertas muda a elegibilidade do Scheduler.
        var closedRegistrations = match.Status == MatchStatus.RegistrationOpen;
        if (match.Status is MatchStatus.RegistrationOpen or MatchStatus.Drawn)
            match.Status = MatchStatus.RegistrationClosed;
        match.UpdatedAt = DateTimeOffset.UtcNow;
        match.Version++;
        Audit(match, userId, "draw.created", draw.Id, new
        {
            seed = result.Seed,
            version = result.AlgorithmVersion,
            candidates = result.DistinctCandidates,
            finalists = result.FinalistCandidates,
            roster = confirmedRegistrations.Select(r => new { playerProfileId = r.PlayerProfileId, slot = r.Slot.ToString() }).ToArray()
        });

        await _db.SaveChangesAsync(ct);
        // O sorteio fechou as inscrições depois do commit: o job precisa pausar/reaplicar agora, com prazo
        // próprio. Sem mudança de elegibilidade (já fechada), nenhuma chamada externa é feita.
        if (closedRegistrations) await ReconcileAfterCommitAsync();
        return (await MapAsync(userId, match, draw.Id, ct))!;
    }

    public async Task<DrawDto> CreateManualDrawAsync(Guid userId, Guid matchId, CreateManualDrawRequest request, CancellationToken ct = default)
    {
        var match = await _db.Matches.FirstOrDefaultAsync(m => m.Id == matchId, ct)
            ?? throw new DomainException("Partida não encontrada.");
        await AccessHelper.RequireAdminForMatchAsync(_db, userId, match, ct);
        DrawRosterGuard.EnsureEditable(match);
        if (request?.Teams is null)
            throw new DomainException("Informe exatamente 3 times para a montagem manual.");

        var confirmedRegistrations = await _db.MatchRegistrations.AsNoTracking()
            .Where(r => r.MatchId == matchId && r.Status == RegistrationStatus.Confirmed)
            .Select(r => new { r.PlayerProfileId, r.Slot })
            .ToListAsync(ct);
        var confirmed = confirmedRegistrations.Select(r => r.PlayerProfileId).ToList();
        if (confirmed.Count < ThreeColorDraw.TeamNames.Count)
            throw new DomainException("É preciso ao menos 3 jogadores confirmados para montar os times.");
        var confirmedIds = confirmed.ToHashSet();
        var profiles = await _db.PlayerProfiles.AsNoTracking()
            .Where(p => confirmedIds.Contains(p.Id))
            .ToDictionaryAsync(p => p.Id, ct);
        var names = await AccessHelper.DisplayNamesForProfilesAsync(_db, confirmed, ct);
        var rotating = RotatingCandidates(confirmedRegistrations.Select(r => (r.PlayerProfileId, r.Slot)).ToList(), profiles, names);
        var parsed = ValidateManualTeams(request.Teams, confirmedIds, profiles, names, rotating, validateColors: true);

        var previous = await _db.TeamDraws.Where(d => d.MatchId == matchId && d.Status != TeamDrawStatus.Superseded).ToListAsync(ct);
        foreach (var p in previous)
            p.Status = TeamDrawStatus.Superseded;

        var draw = new TeamDraw
        {
            Id = Guid.NewGuid(),
            MatchId = matchId,
            Seed = "manual",
            Status = TeamDrawStatus.Draft,
            TeamCount = ThreeColorDraw.TeamNames.Count,
            AlgorithmVersion = "manual-v1",
            CreatedByUserId = userId
        };

        for (var i = 0; i < ThreeColorDraw.TeamNames.Count; i++)
        {
            var input = parsed[i];
            var mt = new MatchTeam
            {
                Id = Guid.NewGuid(),
                TeamDrawId = draw.Id,
                Name = ThreeColorDraw.TeamNames[i],
                Color = input.Color,
                SortOrder = i
            };
            foreach (var member in input.Members)
            {
                mt.Members.Add(new MatchTeamMember
                {
                    Id = Guid.NewGuid(),
                    MatchTeamId = mt.Id,
                    PlayerProfileId = member.Candidate.PlayerProfileId,
                    Role = member.Role,
                    SkillRatingSnapshot = member.Candidate.LineRating,
                    CanPlayGoalkeeperSnapshot = member.Candidate.CanPlayGoalkeeper,
                    GoalkeeperRatingSnapshot = member.Candidate.GoalkeeperRating
                });
            }
            draw.Teams.Add(mt);
        }
        foreach (var pair in BuildGoalkeeperPairs(draw.Id, rotating))
            draw.Teams.Add(pair);

        _db.TeamDraws.Add(draw);
        var closedRegistrations = match.Status == MatchStatus.RegistrationOpen;
        if (match.Status is MatchStatus.RegistrationOpen or MatchStatus.Drawn)
            match.Status = MatchStatus.RegistrationClosed;
        match.UpdatedAt = DateTimeOffset.UtcNow;
        match.Version++;
        Audit(match, userId, "draw.manual", draw.Id, new
        {
            seed = draw.Seed,
            version = draw.AlgorithmVersion,
            candidates = confirmed.Count,
            teams = parsed.Select(t => new { color = t.Color, members = t.Members.Count }).ToList(),
            roster = confirmedRegistrations.Select(r => new { playerProfileId = r.PlayerProfileId, slot = r.Slot.ToString() }).ToArray()
        });

        await _db.SaveChangesAsync(ct);
        if (closedRegistrations) await ReconcileAfterCommitAsync();
        return (await MapAsync(userId, match, draw.Id, ct))!;
    }

    public async Task<DrawDto> UpdateRosterAsync(Guid userId, Guid matchId, Guid drawId, UpdateDrawRosterRequest request, CancellationToken ct = default)
    {
        var (match, draw) = await LoadForAdminAsync(userId, matchId, drawId, ct);
        DrawRosterGuard.EnsureEditable(match);
        if (draw.Status == TeamDrawStatus.Superseded)
            throw new DomainException("Este sorteio foi substituído por outro.");
        var orderedTeams = draw.ColorTeams();
        if (orderedTeams.Count != ThreeColorDraw.TeamNames.Count)
            throw new DomainException("Este sorteio não tem 3 times para editar o elenco.");
        if (request?.Teams is null || request.Teams.Count != ThreeColorDraw.TeamNames.Count)
            throw new DomainException("Informe exatamente 3 times para editar o elenco.");

        var resolved = new List<(MatchTeam Target, ManualDrawTeam Input)>();
        var usedTeamIds = new HashSet<Guid>();
        for (var i = 0; i < request.Teams.Count; i++)
        {
            var input = request.Teams[i];
            MatchTeam? target = null;
            if (input.TeamId is { } teamId && teamId != Guid.Empty)
                target = orderedTeams.FirstOrDefault(t => t.Id == teamId);
            else if (!string.IsNullOrWhiteSpace(input.Name))
                target = orderedTeams.FirstOrDefault(t => string.Equals(t.Name, input.Name.Trim(), StringComparison.OrdinalIgnoreCase));
            else
                target = orderedTeams.ElementAtOrDefault(i);
            if (target is null)
                throw new DomainException("Time não pertence a este sorteio.");
            if (!usedTeamIds.Add(target.Id))
                throw new DomainException("Time repetido na edição do elenco.");
            resolved.Add((target, input));
        }

        var confirmedRegistrations = await _db.MatchRegistrations.AsNoTracking()
            .Where(r => r.MatchId == matchId && r.Status == RegistrationStatus.Confirmed)
            .Select(r => new { r.PlayerProfileId, r.Slot })
            .ToListAsync(ct);
        var confirmed = confirmedRegistrations.Select(r => r.PlayerProfileId).ToList();
        var confirmedIds = confirmed.ToHashSet();
        var profiles = await _db.PlayerProfiles.AsNoTracking()
            .Where(p => confirmedIds.Contains(p.Id))
            .ToDictionaryAsync(p => p.Id, ct);
        var names = await AccessHelper.DisplayNamesForProfilesAsync(_db, confirmed, ct);
        var rotating = RotatingCandidates(confirmedRegistrations.Select(r => (r.PlayerProfileId, r.Slot)).ToList(), profiles, names);
        var rotatingIds = rotating.Select(k => k.PlayerProfileId).ToHashSet();
        var validated = ValidateManualTeams(request.Teams, confirmedIds, profiles, names, rotating, validateColors: false);

        // Mesmos 4 goleiros: as duplas já montadas ficam como estão.
        var savedPairs = draw.GoalkeeperPairs();
        var keepPairs = rotating.Count > 0
            && rotatingIds.SetEquals(savedPairs.SelectMany(t => t.Members).Select(m => m.PlayerProfileId));

        var allMembers = draw.Teams.SelectMany(t => t.Members).ToList();
        var membersByPlayer = allMembers.ToDictionary(m => m.PlayerProfileId);
        var keptPlayerIds = keepPairs ? new HashSet<Guid>(rotatingIds) : [];

        for (var i = 0; i < resolved.Count; i++)
        {
            var target = resolved[i].Target;
            foreach (var parsedMember in validated[i].Members)
            {
                var playerId = parsedMember.Candidate.PlayerProfileId;
                keptPlayerIds.Add(playerId);
                if (membersByPlayer.TryGetValue(playerId, out var existing))
                {
                    if (existing.MatchTeamId != target.Id)
                    {
                        var oldTeam = draw.Teams.FirstOrDefault(t => t.Members.Contains(existing));
                        oldTeam?.Members.Remove(existing);
                        existing.MatchTeamId = target.Id;
                        target.Members.Add(existing);
                    }
                    existing.Role = parsedMember.Role;
                    existing.SkillRatingSnapshot = parsedMember.Candidate.LineRating;
                    existing.CanPlayGoalkeeperSnapshot = parsedMember.Candidate.CanPlayGoalkeeper;
                    existing.GoalkeeperRatingSnapshot = parsedMember.Candidate.GoalkeeperRating;
                }
                else
                {
                    var member = new MatchTeamMember
                    {
                        Id = Guid.NewGuid(),
                        MatchTeamId = target.Id,
                        PlayerProfileId = playerId,
                        Role = parsedMember.Role,
                        SkillRatingSnapshot = parsedMember.Candidate.LineRating,
                        CanPlayGoalkeeperSnapshot = parsedMember.Candidate.CanPlayGoalkeeper,
                        GoalkeeperRatingSnapshot = parsedMember.Candidate.GoalkeeperRating
                    };
                    target.Members.Add(member);
                    _db.MatchTeamMembers.Add(member);
                }
            }
        }

        foreach (var member in allMembers.Where(m => !keptPlayerIds.Contains(m.PlayerProfileId)))
        {
            var oldTeam = draw.Teams.FirstOrDefault(t => t.Members.Contains(member));
            oldTeam?.Members.Remove(member);
            _db.MatchTeamMembers.Remove(member);
        }

        if (!keepPairs)
        {
            foreach (var pair in savedPairs)
            {
                draw.Teams.Remove(pair);
                _db.MatchTeams.Remove(pair);
            }
            _db.MatchTeams.AddRange(BuildGoalkeeperPairs(draw.Id, rotating));
        }

        var wasConfirmed = draw.Status == TeamDrawStatus.Confirmed;
        draw.Status = TeamDrawStatus.Draft;
        draw.ConfirmedAt = null;
        if (match.Status == MatchStatus.Drawn)
            match.Status = MatchStatus.RegistrationClosed;
        match.UpdatedAt = DateTimeOffset.UtcNow;
        match.Version++;
        Audit(match, userId, "draw.roster", draw.Id, new
        {
            teams = resolved.Select((r, i) => new
            {
                teamId = r.Target.Id,
                members = validated[i].Members.Select(m => new
                {
                    playerProfileId = m.Candidate.PlayerProfileId,
                    role = m.Role.ToString()
                }).ToList()
            }).ToList(),
            roster = validated.SelectMany(t => t.Members)
                .Select(m => new { playerProfileId = m.Candidate.PlayerProfileId, slot = m.Role.ToString() })
                .Concat(rotating.Select(k => new { playerProfileId = k.PlayerProfileId, slot = nameof(TeamRole.Goalkeeper) }))
                .ToArray(),
            invalidatedConfirmation = wasConfirmed
        });

        await _db.SaveChangesAsync(ct);
        return (await MapAsync(userId, match, draw.Id, ct))!;
    }

    public async Task<DrawDto> UpdateColorsAsync(Guid userId, Guid matchId, Guid drawId, UpdateDrawColorsRequest request, CancellationToken ct = default)
    {
        var (match, draw) = await LoadForAdminAsync(userId, matchId, drawId, ct);
        if (match.Status is MatchStatus.Completed or MatchStatus.Cancelled)
            throw new DomainException("Partida encerrada ou cancelada: as cores dos times não podem ser alteradas.");
        if (draw.Status == TeamDrawStatus.Superseded)
            throw new DomainException("Este sorteio foi substituído por outro.");
        if (request?.Teams is null || request.Teams.Count == 0)
            throw new DomainException("Informe ao menos uma cor de time para atualizar.");

        var orderedTeams = draw.ColorTeams();
        var pending = new Dictionary<Guid, string?>();
        foreach (var assignment in request.Teams)
        {
            MatchTeam? target = null;
            if (assignment.TeamId is { } teamId && teamId != Guid.Empty)
                target = orderedTeams.FirstOrDefault(t => t.Id == teamId);
            else if (!string.IsNullOrWhiteSpace(assignment.TeamName))
                target = orderedTeams.FirstOrDefault(t => string.Equals(t.Name, assignment.TeamName.Trim(), StringComparison.OrdinalIgnoreCase));
            else if (assignment.SortOrder is { } sortOrder)
                target = orderedTeams.FirstOrDefault(t => t.SortOrder == sortOrder);
            if (target is null)
                throw new DomainException("Time não pertence a este sorteio.");
            if (pending.ContainsKey(target.Id))
                throw new DomainException("Time repetido na atualização de cores.");
            pending[target.Id] = NormalizeOptionalColor(assignment.Color);
        }

        var resultingColors = orderedTeams.ToDictionary(
            t => t.Id,
            t => pending.TryGetValue(t.Id, out var assigned)
                ? ThreeColorDraw.ColorOf(new MatchTeam { Name = t.Name, Color = assigned })
                : ThreeColorDraw.ColorOf(t));
        if (resultingColors.Values.Where(c => c is not null).GroupBy(c => c!, StringComparer.Ordinal).Any(g => g.Count() > 1))
            throw new DomainException("Não repita a mesma cor em times do sorteio.");

        foreach (var (teamId, color) in pending)
            orderedTeams.First(t => t.Id == teamId).Color = color;

        match.UpdatedAt = DateTimeOffset.UtcNow;
        match.Version++;
        Audit(match, userId, "draw.colors", draw.Id, new
        {
            colors = orderedTeams.Select(t => new { teamId = t.Id, color = t.Color }).ToList()
        });
        await _db.SaveChangesAsync(ct);
        return (await MapAsync(userId, match, draw.Id, ct))!;
    }

    /// <summary>
    /// Troca quem forma cada dupla de goleiros. Como as cores, é acerto de última hora: não desfaz a confirmação
    /// e pode ser feito até o dia ser encerrado. Partidas já lançadas guardam os próprios goleiros.
    /// </summary>
    public async Task<DrawDto> UpdateGoalkeeperPairsAsync(Guid userId, Guid matchId, Guid drawId, UpdateGoalkeeperPairsRequest request, CancellationToken ct = default)
    {
        var (match, draw) = await LoadForAdminAsync(userId, matchId, drawId, ct);
        if (match.Status is MatchStatus.Completed or MatchStatus.Cancelled)
            throw new DomainException("Partida encerrada ou cancelada: as duplas de goleiros não podem ser alteradas.");
        if (draw.Status == TeamDrawStatus.Superseded)
            throw new DomainException("Este sorteio foi substituído por outro.");
        var pairs = draw.GoalkeeperPairs();
        if (pairs.Count != GoalkeeperRotation.PairNames.Count)
            throw new DomainException("Este sorteio não tem rodízio de goleiros. As duplas existem só com 4 goleiros na lista.");
        if (request?.Pairs is null || request.Pairs.Count != pairs.Count || request.Pairs.Any(p => p is null || p.Count != 2))
            throw new DomainException("Informe 2 duplas com 2 goleiros cada.");
        var members = pairs.SelectMany(t => t.Members).ToDictionary(m => m.PlayerProfileId);
        var requested = request.Pairs.SelectMany(p => p).ToList();
        if (!members.Keys.ToHashSet().SetEquals(requested) || requested.Distinct().Count() != requested.Count)
            throw new DomainException("As duplas devem ter os 4 goleiros do sorteio, sem repetir.");

        for (var i = 0; i < pairs.Count; i++)
            foreach (var playerId in request.Pairs[i])
                members[playerId].MatchTeamId = pairs[i].Id;

        match.UpdatedAt = DateTimeOffset.UtcNow;
        match.Version++;
        Audit(match, userId, "draw.goalkeeper_pairs", draw.Id, new { pairs = request.Pairs });
        await _db.SaveChangesAsync(ct);
        return (await MapAsync(userId, match, draw.Id, ct))!;
    }

    private static IReadOnlyList<DrawCandidate> RotatingCandidates(
        IReadOnlyCollection<(Guid PlayerProfileId, TeamRole Slot)> confirmed,
        IReadOnlyDictionary<Guid, PlayerProfile> profiles,
        IReadOnlyDictionary<Guid, string> names)
        => GoalkeeperRotation.Select(confirmed, c => c.Slot)
            .Select(c => profiles[c.PlayerProfileId])
            .Select(p => new DrawCandidate(p.Id, names.GetValueOrDefault(p.Id, "Jogador"), p.SkillRating, p.CanPlayGoalkeeper, p.GoalkeeperRating, TeamRole.Goalkeeper))
            .ToList();

    /// <summary>Duplas iniciais, em ordem alfabética; o admin troca na hora com UpdateGoalkeeperPairsAsync.</summary>
    private static List<MatchTeam> BuildGoalkeeperPairs(Guid drawId, IReadOnlyList<DrawCandidate> keepers)
        => keepers.OrderBy(k => k.DisplayName, StringComparer.OrdinalIgnoreCase).ThenBy(k => k.PlayerProfileId).Chunk(2)
            .Select((pair, i) =>
            {
                var team = new MatchTeam
                {
                    Id = Guid.NewGuid(),
                    TeamDrawId = drawId,
                    Name = GoalkeeperRotation.PairNames[i],
                    SortOrder = ThreeColorDraw.TeamNames.Count + i
                };
                foreach (var keeper in pair)
                    team.Members.Add(new MatchTeamMember
                    {
                        Id = Guid.NewGuid(),
                        MatchTeamId = team.Id,
                        PlayerProfileId = keeper.PlayerProfileId,
                        Role = TeamRole.Goalkeeper,
                        SkillRatingSnapshot = keeper.LineRating,
                        CanPlayGoalkeeperSnapshot = keeper.CanPlayGoalkeeper,
                        GoalkeeperRatingSnapshot = keeper.GoalkeeperRating
                    });
                return team;
            }).ToList();

    public async Task<TeamColorsDto> GetTeamColorsAsync(Guid userId, Guid groupId, CancellationToken ct = default)
    {
        await AccessHelper.RequireMemberAsync(_db, userId, groupId, ct);
        var group = await _db.FootballGroups.AsNoTracking().FirstOrDefaultAsync(g => g.Id == groupId, ct)
            ?? throw new DomainException("Grupo não encontrado.");
        var settings = GroupSettings.Parse(group.SettingsJson);
        return new TeamColorsDto(ThreeColorDraw.AvailableColors, settings.GetActiveTeamColors());
    }

    public async Task<TeamColorsDto> UpdateTeamColorsAsync(Guid userId, Guid groupId, UpdateTeamColorsRequest request, CancellationToken ct = default)
    {
        await AccessHelper.RequireMemberAsync(_db, userId, groupId, ct, adminOnly: true);
        ThreeColorDraw.ValidateActiveColors(request?.ActiveColors);
        var activeColors = request!.ActiveColors!.ToList();

        for (var attempt = 0; attempt < 3; attempt++)
        {
            await using var tx = await _db.Database.BeginTransactionAsync(ct);
            var group = await _db.FootballGroups.AsNoTracking().FirstOrDefaultAsync(g => g.Id == groupId, ct)
                ?? throw new DomainException("Grupo não encontrado.");
            var originalJson = group.SettingsJson;
            var settings = GroupSettings.Parse(originalJson);
            settings.ActiveTeamColors = activeColors;
            var updatedJson = settings.ToJson();

            var affected = await _db.FootballGroups
                .Where(g => g.Id == groupId && g.SettingsJson == originalJson)
                .ExecuteUpdateAsync(setters => setters.SetProperty(g => g.SettingsJson, updatedJson), ct);
            if (affected != 1)
            {
                await tx.RollbackAsync(ct);
                continue;
            }

            _db.AuditEntries.Add(new AuditEntry
            {
                Id = Guid.NewGuid(),
                GroupId = groupId,
                ActorUserId = userId,
                Action = "group.team_colors",
                EntityType = nameof(FootballGroup),
                EntityId = groupId,
                PayloadJson = JsonSerializer.Serialize(new { activeColors = settings.ActiveTeamColors })
            });
            await _db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
            return new TeamColorsDto(ThreeColorDraw.AvailableColors, settings.GetActiveTeamColors());
        }

        throw new ConflictException("O grupo foi alterado por outra operação. Tente novamente.", "team_colors_conflict");
    }

    private static string? NormalizeOptionalColor(string? color)
    {
        if (string.IsNullOrWhiteSpace(color)) return null;
        var trimmed = color.Trim();
        if (!ThreeColorDraw.AvailableColors.Contains(trimmed))
            throw new DomainException("Cor inválida. Use uma das cores disponíveis no catálogo.");
        return trimmed;
    }

    private sealed record ParsedManualMember(DrawCandidate Candidate, TeamRole Role);
    private sealed record ParsedManualTeam(string? Color, List<ParsedManualMember> Members);

    private static List<ParsedManualTeam> ValidateManualTeams(
        IReadOnlyList<ManualDrawTeam>? teams,
        IReadOnlySet<Guid> confirmedIds,
        IReadOnlyDictionary<Guid, PlayerProfile> profiles,
        IReadOnlyDictionary<Guid, string> names,
        IReadOnlyList<DrawCandidate> rotating,
        bool validateColors)
    {
        if (teams is null || teams.Count != ThreeColorDraw.TeamNames.Count)
            throw new DomainException("Informe exatamente 3 times.");
        var usedPlayers = new HashSet<Guid>();
        var usedColors = new HashSet<string>(StringComparer.Ordinal);
        var result = new List<ParsedManualTeam>();
        foreach (var team in teams)
        {
            if (team?.Members is null)
                throw new DomainException("Informe os jogadores de cada time.");
            var color = validateColors ? NormalizeOptionalColor(team.Color) : null;
            if (color is not null && !usedColors.Add(color))
                throw new DomainException("Não repita a mesma cor em times do sorteio.");
            var members = new List<ParsedManualMember>();
            foreach (var member in team.Members)
            {
                if (member is null)
                    throw new DomainException("Jogador inválido no sorteio manual.");
                if (!Enum.IsDefined(member.Role))
                    throw new DomainException("Função inválida no sorteio manual. Use Goalkeeper ou Line.");
                if (!confirmedIds.Contains(member.PlayerProfileId) || !profiles.TryGetValue(member.PlayerProfileId, out var profile))
                    throw new DomainException("Jogador não confirmado nesta partida não pode entrar no sorteio manual.");
                if (!usedPlayers.Add(member.PlayerProfileId))
                    throw new DomainException("Jogador repetido no sorteio manual.");
                var displayName = names.GetValueOrDefault(profile.Id, "Jogador");
                if (rotating.Any(k => k.PlayerProfileId == profile.Id))
                    throw new DomainException($"{displayName} está no rodízio de goleiros e não entra em um time.");
                if (rotating.Count > 0 && member.Role == TeamRole.Goalkeeper)
                    throw new DomainException("Com 4 goleiros em rodízio, os times têm só jogadores de linha.");
                if (member.Role == TeamRole.Goalkeeper && !profile.CanPlayGoalkeeper)
                    throw new DomainException($"{displayName} não está marcado como apto para o gol.");
                var candidate = new DrawCandidate(
                    profile.Id,
                    displayName,
                    profile.SkillRating,
                    profile.CanPlayGoalkeeper,
                    profile.GoalkeeperRating);
                members.Add(new ParsedManualMember(candidate, member.Role));
            }
            result.Add(new ParsedManualTeam(color, members));
        }
        usedPlayers.UnionWith(rotating.Select(k => k.PlayerProfileId));
        if (usedPlayers.Count != confirmedIds.Count || confirmedIds.Any(id => !usedPlayers.Contains(id)))
            throw new DomainException("Todos os jogadores confirmados devem ser alocados nos times.");
        return result;
    }

    public async Task<DrawDto> ConfirmDrawAsync(Guid userId, Guid matchId, Guid drawId, CancellationToken ct = default)
    {
        var (match, draw) = await LoadForAdminAsync(userId, matchId, drawId, ct);
        if (draw.Status == TeamDrawStatus.Confirmed)
            return (await MapAsync(userId, match, draw.Id, ct))!; // confirmação repetida: idempotente

        DrawRosterGuard.EnsureEditable(match);
        var current = await MapAsync(userId, match, draw.Id, ct)
            ?? throw new DomainException("Sorteio não encontrado.");
        if (current.RosterChanged)
            throw new DomainException("A lista de confirmados mudou depois do sorteio. Refaça o sorteio ou ajuste antes de confirmar.");
        if (current.Blockers.Count > 0)
            throw new DomainException(string.Join(" ", current.Blockers));

        draw.Status = TeamDrawStatus.Confirmed;
        draw.ConfirmedAt = DateTimeOffset.UtcNow;
        // A confirmação pode partir de uma partida ainda aberta: fechar e sortear muda a elegibilidade.
        var closedRegistrations = match.Status == MatchStatus.RegistrationOpen;
        if (match.Status == MatchStatus.RegistrationOpen)
        {
            MatchTransitions.EnsureTransition(match.Status, MatchStatus.RegistrationClosed);
            match.Status = MatchStatus.RegistrationClosed;
        }
        if (match.Status == MatchStatus.RegistrationClosed)
        {
            MatchTransitions.EnsureTransition(match.Status, MatchStatus.Drawn);
            match.Status = MatchStatus.Drawn;
        }
        match.UpdatedAt = DateTimeOffset.UtcNow;
        match.Version++; // duas confirmações simultâneas: a segunda falha por concorrência (409)
        Audit(match, userId, "draw.confirmed", draw.Id, new { seed = draw.Seed });

        if (_notifications is not null)
        {
            var assignments = draw.Teams
                .SelectMany(t => t.Members.Select(m => (m.PlayerProfileId, GoalkeeperRotation.IsPair(t) ? "rodízio de goleiros" : t.Name)))
                .ToList();
            await _notifications.EnqueueDrawPublishedAsync(match.GroupId, match.Id, draw.Id, draw.ConfirmedAt!.Value, assignments, ct);
        }

        await _db.SaveChangesAsync(ct);
        _notifications?.SignalDispatcher();
        if (closedRegistrations) await ReconcileAfterCommitAsync();
        return (await MapAsync(userId, match, drawId, ct))!;
    }

    public async Task<DrawDto?> GetCurrentAsync(Guid userId, Guid matchId, CancellationToken ct = default)
    {
        var match = await _db.Matches.AsNoTracking().FirstOrDefaultAsync(m => m.Id == matchId, ct);
        if (match is null) return null;
        var (membership, _) = await AccessHelper.RequireMemberAsync(_db, userId, match.GroupId, ct);
        var isAdmin = membership.Role == GroupRole.Admin;

        var draws = await _db.TeamDraws.AsNoTracking()
            .Where(d => d.MatchId == matchId && d.Status != TeamDrawStatus.Superseded)
            .ToListAsync(ct);
        // Jogador vê só a escalação confirmada; a prévia é do admin.
        var draw = draws
            .Where(d => isAdmin || d.Status == TeamDrawStatus.Confirmed)
            .OrderByDescending(d => d.CreatedAt)
            .FirstOrDefault();
        if (draw is null) return null;
        return await MapAsync(userId, match, draw.Id, ct);
    }

    /// <summary>
    /// Troca dois jogadores de lugar (time e função). Quem passa a ser goleiro precisa estar apto.
    /// A troca invalida a confirmação anterior e fica registrada como desvio na auditoria.
    /// </summary>
    public async Task<DrawDto> SwapPlayersAsync(Guid userId, Guid matchId, Guid drawId, Guid playerA, Guid playerB, CancellationToken ct = default)
    {
        var (match, draw) = await LoadForAdminAsync(userId, matchId, drawId, ct);
        DrawRosterGuard.EnsureEditable(match);
        if (draw.Status == TeamDrawStatus.Superseded)
            throw new DomainException("Este sorteio foi substituído por outro.");

        var members = draw.Teams.SelectMany(t => t.Members).ToList();
        var ma = members.FirstOrDefault(m => m.PlayerProfileId == playerA)
            ?? throw new DomainException("O primeiro jogador não está no sorteio.");
        var mb = members.FirstOrDefault(m => m.PlayerProfileId == playerB)
            ?? throw new DomainException("O segundo jogador não está no sorteio.");
        var pairIds = draw.GoalkeeperPairs().Select(t => t.Id).ToHashSet();
        if (pairIds.Contains(ma.MatchTeamId) || pairIds.Contains(mb.MatchTeamId))
            throw new DomainException("Goleiro do rodízio não troca com jogador de time. Ajuste as duplas de goleiros.");
        if (ma.MatchTeamId == mb.MatchTeamId && ma.Role == mb.Role)
            throw new DomainException("Os dois jogadores já estão no mesmo time e na mesma função.");

        var profiles = await _db.PlayerProfiles.Where(p => p.Id == playerA || p.Id == playerB).ToDictionaryAsync(p => p.Id, ct);
        var names = await AccessHelper.DisplayNamesForProfilesAsync(_db, [playerA, playerB], ct);
        EnsureCanTakeRole(mb.Role, ma, profiles[playerA], names.GetValueOrDefault(playerA, "Jogador"));
        EnsureCanTakeRole(ma.Role, mb, profiles[playerB], names.GetValueOrDefault(playerB, "Jogador"));

        var from = new { team = ma.MatchTeamId, role = ma.Role };
        (ma.MatchTeamId, mb.MatchTeamId) = (mb.MatchTeamId, ma.MatchTeamId);
        (ma.Role, mb.Role) = (mb.Role, ma.Role);

        var wasConfirmed = draw.Status == TeamDrawStatus.Confirmed;
        draw.Status = TeamDrawStatus.Draft;
        draw.ConfirmedAt = null;
        if (match.Status == MatchStatus.Drawn)
            match.Status = MatchStatus.RegistrationClosed;
        match.UpdatedAt = DateTimeOffset.UtcNow;
        match.Version++;
        Audit(match, userId, "draw.swap", draw.Id, new
        {
            playerA, playerB, fromTeam = from.team, fromRole = from.role.ToString(), invalidatedConfirmation = wasConfirmed
        });

        await _db.SaveChangesAsync(ct);
        return (await MapAsync(userId, match, draw.Id, ct))!;
    }

    /// <summary>
    /// Reconciliação pós-commit com prazo interno: o sorteio já foi confirmado no banco e o cancelamento
    /// do cliente não pode impedir o rearme. A pendência é registrada antes do I/O pelo sincronizador.
    /// </summary>
    private async Task ReconcileAfterCommitAsync()
    {
        if (_schedulerSync is null) return;
        using var deadline = new CancellationTokenSource(PostCommitTimeout);
        try
        {
            await _schedulerSync.ReconcileAsync(deadline.Token);
        }
        catch (OperationCanceledException)
        {
            // Pendência durável; o contrato da agenda expõe schedulerSync.pending.
        }
    }

    private static void EnsureCanTakeRole(TeamRole newRole, MatchTeamMember member, PlayerProfile profile, string name)
    {
        if (newRole != TeamRole.Goalkeeper || member.Role == TeamRole.Goalkeeper) return;
        if (!profile.CanPlayGoalkeeper)
            throw new DomainException($"{name} não está marcado como apto para o gol.");
        // Atualiza o retrato de goleiro de quem assume o gol na troca.
        member.CanPlayGoalkeeperSnapshot = true;
        member.GoalkeeperRatingSnapshot = profile.GoalkeeperRating;
    }

    private async Task<(Match Match, TeamDraw Draw)> LoadForAdminAsync(Guid userId, Guid matchId, Guid drawId, CancellationToken ct)
    {
        // Carrega a partida (com tracking) antes do sorteio: a versão lida é a mesma do snapshot validado.
        var match = await _db.Matches.FirstOrDefaultAsync(m => m.Id == matchId, ct)
            ?? throw new DomainException("Partida não encontrada.");
        await AccessHelper.RequireAdminForMatchAsync(_db, userId, match, ct);
        var draw = await _db.TeamDraws.Include(d => d.Teams).ThenInclude(t => t.Members)
            .FirstOrDefaultAsync(d => d.Id == drawId && d.MatchId == matchId, ct)
            ?? throw new DomainException("Sorteio não encontrado nesta partida.");
        return (match, draw);
    }

    private void Audit(Match match, Guid userId, string action, Guid drawId, object payload)
        => _db.AuditEntries.Add(new AuditEntry
        {
            Id = Guid.NewGuid(),
            GroupId = match.GroupId,
            ActorUserId = userId,
            Action = action,
            EntityType = nameof(TeamDraw),
            EntityId = drawId,
            PayloadJson = JsonSerializer.Serialize(payload)
        });

    private async Task<DrawDto?> MapAsync(Guid userId, Match match, Guid drawId, CancellationToken ct)
    {
        var isAdmin = await _db.GroupMemberships.AsNoTracking().AnyAsync(
            m => m.UserId == userId && m.GroupId == match.GroupId && m.Status == MembershipStatus.Active && m.Role == GroupRole.Admin, ct);

        // Lê o estado salvo + alterações pendentes no contexto (após troca, antes de recarregar).
        var draw = await _db.TeamDraws.Include(d => d.Teams).ThenInclude(t => t.Members)
            .FirstOrDefaultAsync(d => d.Id == drawId, ct);
        if (draw is null) return null;

        var memberIds = draw.Teams.SelectMany(t => t.Members).Select(m => m.PlayerProfileId).ToList();
        var confirmedRegistrations = await _db.MatchRegistrations.AsNoTracking()
            .Where(r => r.MatchId == match.Id && r.Status == RegistrationStatus.Confirmed)
            .Select(r => new { r.PlayerProfileId, r.Slot }).ToListAsync(ct);
        var confirmed = confirmedRegistrations.Select(r => (r.PlayerProfileId, r.Slot)).ToList();
        var confirmedIds = confirmedRegistrations.Select(r => r.PlayerProfileId).ToList();
        var names = await AccessHelper.DisplayNamesForProfilesAsync(_db, memberIds.Union(confirmedIds), ct);
        string Name(Guid id) => names.GetValueOrDefault(id, "Jogador");

        var legacy = draw.AlgorithmVersion is null;
        var pairs = draw.GoalkeeperPairs();
        var colorTeams = draw.ColorTeams().Select(t => new ColorTeam(
            t.Name, t.SortOrder,
            t.Members
                .OrderByDescending(m => m.Role).ThenByDescending(m => m.SkillRatingSnapshot).ThenBy(m => Name(m.PlayerProfileId), StringComparer.OrdinalIgnoreCase)
                .Select(m => new ColorTeamMember(m.PlayerProfileId, Name(m.PlayerProfileId), m.Role, m.SkillRatingSnapshot,
                    m.CanPlayGoalkeeperSnapshot, m.GoalkeeperRatingSnapshot)).ToList())).ToList();
        var balance = ThreeColorDraw.Evaluate(colorTeams, rotatingGoalkeepers: pairs.Count > 0);

        var drawSlots = await DrawRosterGuard.ResolveRosterSlotsAsync(_db, draw, ct);
        var (rosterChanged, changes) = DrawRosterGuard.Compare(memberIds, confirmed, drawSlots, Name);
        var warnings = legacy ? ["Sorteio antigo (Time A/B): cores e goleiros indisponíveis."] : balance.Warnings.ToList();
        var blockers = legacy ? [] : balance.Blockers.ToList();
        var locked = !DrawRosterGuard.IsEditable(match.Status);
        var canConfirm = draw.Status == TeamDrawStatus.Draft && !rosterChanged && blockers.Count == 0 && !locked;

        // Evaluate preserva a ordem por SortOrder: time i, entidade i e métrica i são o mesmo time.
        var entities = draw.ColorTeams();
        var teams = colorTeams.Select((ct2, i) =>
        {
            var entity = entities[i];
            var m = balance.Teams[i];
            var color = ThreeColorDraw.ColorOf(entity);
            return new DrawTeamDto(
                entity.Id, entity.Name, color, entity.SortOrder, m.LineCount,
                isAdmin ? m.LineSum : null,
                isAdmin ? m.LineAverage : null,
                legacy ? null : m.Goalkeeper?.DisplayName,
                isAdmin && !legacy ? m.Goalkeeper?.GoalkeeperRating : null,
                ct2.Members.Select(x => new DrawMemberDto(
                    x.PlayerProfileId, x.DisplayName, x.Role.ToString(),
                    isAdmin ? x.LineRating : null,
                    isAdmin ? x.GoalkeeperRating : null)).ToList(),
                isAdmin ? m.LineSum : null);
        }).ToList();

        return new DrawDto(
            draw.Id, draw.MatchId, draw.Seed, draw.Status.ToString(), draw.TeamCount, draw.AlgorithmVersion, legacy,
            draw.CreatedAt, draw.ConfirmedAt,
            isAdmin ? balance.LineSumSpread : null,
            isAdmin ? balance.LineAverageSpread : null,
            isAdmin ? balance.LineSumSpread : null,
            balance.LineCountSpread,
            balance.TotalCountSpread,
            legacy ? 0 : balance.GoalkeepersAssigned,
            isAdmin && !legacy ? balance.GoalkeeperSpread : null,
            isAdmin ? warnings : [],
            isAdmin ? blockers : [],
            isAdmin && rosterChanged,
            isAdmin ? changes : [],
            isAdmin && canConfirm,
            locked,
            teams,
            pairs.Select(p => new GoalkeeperPairDto(
                p.Id, p.Name,
                p.Members.OrderBy(m => Name(m.PlayerProfileId), StringComparer.OrdinalIgnoreCase)
                    .Select(m => new DrawMemberDto(
                        m.PlayerProfileId, Name(m.PlayerProfileId), m.Role.ToString(),
                        isAdmin ? m.SkillRatingSnapshot : null,
                        isAdmin ? m.GoalkeeperRatingSnapshot : null)).ToList())).ToList());
    }
}

/// <summary>Regras que protegem o elenco sorteado quando a lista muda (PR-3/PO-3).</summary>
public static class DrawRosterGuard
{
    public static bool IsEditable(MatchStatus status)
        => status is MatchStatus.RegistrationOpen or MatchStatus.RegistrationClosed or MatchStatus.Drawn;

    public static void EnsureEditable(Match match)
    {
        if (!IsEditable(match.Status))
            throw new DomainException("Partida em andamento ou encerrada: o elenco sorteado está preservado e não pode ser alterado.");
    }

    public static (bool Changed, IReadOnlyList<string> Changes) Compare(
        IEnumerable<Guid> drawMembers, IEnumerable<Guid> confirmed, Func<Guid, string> name)
        => Compare(drawMembers, confirmed.Select(id => (id, TeamRole.Line)), drawSlots: null, name);

    public static (bool Changed, IReadOnlyList<string> Changes) Compare(
        IEnumerable<Guid> drawMembers,
        IEnumerable<(Guid PlayerProfileId, TeamRole Slot)> confirmed,
        IReadOnlyDictionary<Guid, TeamRole>? drawSlots,
        Func<Guid, string> name)
    {
        var inDraw = drawMembers.ToHashSet();
        var current = confirmed.ToList();
        var nowConfirmed = current.Select(c => c.PlayerProfileId).ToHashSet();
        var left = inDraw.Except(nowConfirmed).Select(name).OrderBy(x => x, StringComparer.OrdinalIgnoreCase).ToList();
        var joined = nowConfirmed.Except(inDraw).Select(name).OrderBy(x => x, StringComparer.OrdinalIgnoreCase).ToList();
        var slotChanges = new List<string>();
        if (drawSlots is not null)
        {
            foreach (var (playerProfileId, slot) in current)
            {
                if (drawSlots.TryGetValue(playerProfileId, out var previousSlot) && previousSlot != slot)
                    slotChanges.Add($"{name(playerProfileId)} ({previousSlot} → {slot})");
            }
        }
        slotChanges = slotChanges.OrderBy(x => x, StringComparer.OrdinalIgnoreCase).ToList();
        var changes = new List<string>();
        if (left.Count > 0) changes.Add($"Saíram da lista: {string.Join(", ", left)}.");
        if (joined.Count > 0) changes.Add($"Entraram na lista: {string.Join(", ", joined)}.");
        if (slotChanges.Count > 0) changes.Add($"Mudaram de vaga: {string.Join(", ", slotChanges)}.");
        return (changes.Count > 0, changes);
    }

    /// <summary>
    /// Extrai o retrato de vagas (jogador, slot) gravado na auditoria de criação/edição do sorteio.
    /// Sorteios anteriores ao retrato caem nas funções do próprio sorteio.
    /// </summary>
    public static async Task<IReadOnlyDictionary<Guid, TeamRole>> ResolveRosterSlotsAsync(
        AppDbContext db, TeamDraw draw, CancellationToken ct)
    {
        var snapshot = await LoadRosterSlotsAsync(db, draw.Id, ct);
        if (snapshot is not null) return snapshot;
        return draw.Teams.SelectMany(t => t.Members)
            .GroupBy(m => m.PlayerProfileId)
            .ToDictionary(g => g.Key, g => g.First().Role);
    }

    /// <summary>Extrai o retrato de vagas (jogador, slot) gravado na auditoria de criação/edição do sorteio.</summary>
    public static async Task<IReadOnlyDictionary<Guid, TeamRole>?> LoadRosterSlotsAsync(
        AppDbContext db, Guid drawId, CancellationToken ct)
    {
        var entries = await db.AuditEntries.AsNoTracking()
            .Where(a => a.EntityType == nameof(TeamDraw) && a.EntityId == drawId
                && (a.Action == "draw.created" || a.Action == "draw.manual" || a.Action == "draw.roster"))
            .ToListAsync(ct);
        foreach (var entry in entries.OrderByDescending(e => e.CreatedAt))
        {
            try
            {
                using var document = JsonDocument.Parse(entry.PayloadJson);
                if (!document.RootElement.TryGetProperty("roster", out var roster) || roster.ValueKind != JsonValueKind.Array)
                    continue;
                var slots = new Dictionary<Guid, TeamRole>();
                foreach (var item in roster.EnumerateArray())
                {
                    if (item.ValueKind != JsonValueKind.Object) continue;
                    if (!item.TryGetProperty("playerProfileId", out var idElement) || !Guid.TryParse(idElement.GetString(), out var id)) continue;
                    if (!item.TryGetProperty("slot", out var slotElement)) continue;
                    if (!Enum.TryParse<TeamRole>(slotElement.GetString(), ignoreCase: true, out var slot)) continue;
                    slots[id] = slot;
                }
                if (slots.Count > 0) return slots;
            }
            catch (JsonException)
            {
                // Auditoria antiga ou inválida: segue sem retrato de vagas.
            }
        }
        return null;
    }

    /// <summary>
    /// Chamado quando a lista de confirmados muda (desistência, remoção, promoção, limite).
    /// Se o elenco do sorteio ativo não bate mais com os confirmados, a confirmação cai e a partida volta a
    /// "inscrições encerradas" até o admin refazer ou revisar o sorteio.
    /// </summary>
    public static Task InvalidateIfRosterChangedAsync(
        AppDbContext db, Match match, IEnumerable<Guid> confirmedIds, CancellationToken ct)
        => InvalidateCoreAsync(db, match, confirmedIds, confirmedWithSlots: null, ct);

    public static Task InvalidateIfRosterChangedAsync(
        AppDbContext db, Match match, IEnumerable<(Guid PlayerProfileId, TeamRole Slot)> confirmed, CancellationToken ct)
    {
        var list = confirmed.ToList();
        return InvalidateCoreAsync(db, match, list.Select(c => c.PlayerProfileId), list, ct);
    }

    private static async Task InvalidateCoreAsync(
        AppDbContext db, Match match, IEnumerable<Guid> confirmedIds,
        IReadOnlyList<(Guid PlayerProfileId, TeamRole Slot)>? confirmedWithSlots, CancellationToken ct)
    {
        // Defesa em profundidade: depois do início (ou encerrada) a escalação confirmada nunca é rebaixada.
        if (!IsEditable(match.Status)) return;

        // Ordenação em memória: SQLite não ordena DateTimeOffset no banco.
        var draw = (await db.TeamDraws.Include(d => d.Teams).ThenInclude(t => t.Members)
                .Where(d => d.MatchId == match.Id && d.Status != TeamDrawStatus.Superseded)
                .ToListAsync(ct))
            .OrderByDescending(d => d.CreatedAt)
            .FirstOrDefault();
        if (draw is null) return;

        var memberIds = draw.Teams.SelectMany(t => t.Members).Select(m => m.PlayerProfileId);
        bool changed;
        if (confirmedWithSlots is null)
            changed = Compare(memberIds, confirmedIds, _ => "").Changed;
        else
        {
            var drawSlots = await ResolveRosterSlotsAsync(db, draw, ct);
            changed = Compare(memberIds, confirmedWithSlots, drawSlots, _ => "").Changed;
        }
        if (!changed) return;

        if (draw.Status == TeamDrawStatus.Confirmed)
        {
            draw.Status = TeamDrawStatus.Draft;
            draw.ConfirmedAt = null;
        }
        if (match.Status == MatchStatus.Drawn)
            match.Status = MatchStatus.RegistrationClosed;
    }
}
