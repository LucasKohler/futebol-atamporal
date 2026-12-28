using FutebolAtemporal.Application.Abstractions;
using FutebolAtemporal.Application.Auth;
using FutebolAtemporal.Application.Notifications;
using FutebolAtemporal.Domain.Entities;
using FutebolAtemporal.Domain.Enums;
using FutebolAtemporal.Domain.Exceptions;
using FutebolAtemporal.Domain.Services;
using FutebolAtemporal.Infrastructure.Identity;
using FutebolAtemporal.Infrastructure.Persistence;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace FutebolAtemporal.Infrastructure.Services;

public sealed class GroupQueryService : IGroupQueryService
{
    private readonly AppDbContext _db;
    private readonly UserManager<ApplicationUser> _users;
    private readonly TimeProvider _clock;
    private readonly INotificationTriggerService? _notifications;

    public GroupQueryService(AppDbContext db, UserManager<ApplicationUser> users, TimeProvider? clock = null, INotificationTriggerService? notifications = null)
    {
        _db = db;
        _users = users;
        _clock = clock ?? TimeProvider.System;
        _notifications = notifications;
    }

    public async Task<GroupDto?> GetCurrentGroupAsync(Guid userId, CancellationToken ct = default)
    {
        var membership = await _db.GroupMemberships.AsNoTracking()
            .Where(m => m.UserId == userId && m.Status == MembershipStatus.Active)
            .OrderBy(m => m.Id)
            .Select(m => new { m.GroupId, m.Role })
            .FirstOrDefaultAsync(ct);

        if (membership is null)
            return null;

        var group = await _db.FootballGroups.AsNoTracking().FirstOrDefaultAsync(g => g.Id == membership.GroupId, ct);
        if (group is null)
            return null;
        var settings = GroupSettings.Parse(group.SettingsJson);

        return new GroupDto(group.Id, group.Name, group.Slug, group.TimeZoneId, membership.Role.ToString(),
            settings.DefaultPlayerLimit, settings.DefaultGoalkeeperLimit);
    }

    public async Task<GroupDto?> GetByIdAsync(Guid groupId, Guid userId, CancellationToken ct = default)
    {
        var membership = await _db.GroupMemberships.AsNoTracking()
            .FirstOrDefaultAsync(m => m.GroupId == groupId && m.UserId == userId && m.Status == MembershipStatus.Active, ct);
        if (membership is null)
            return null;

        var group = await _db.FootballGroups.AsNoTracking().FirstOrDefaultAsync(g => g.Id == groupId, ct);
        if (group is null)
            return null;
        var settings = GroupSettings.Parse(group.SettingsJson);

        return new GroupDto(group.Id, group.Name, group.Slug, group.TimeZoneId, membership.Role.ToString(),
            settings.DefaultPlayerLimit, settings.DefaultGoalkeeperLimit);
    }

    public async Task<IReadOnlyList<GroupPlayerDto>> ListPlayersAsync(Guid userId, Guid groupId, CancellationToken ct = default)
    {
        await AccessHelper.RequireMemberAsync(_db, userId, groupId, ct, adminOnly: true);

        var monthly = await _db.MonthlyMemberships.AsNoTracking()
            .Where(m => m.GroupId == groupId && m.Status == MonthlyMembershipStatus.Active)
            .Select(m => m.PlayerProfileId)
            .ToListAsync(ct);
        var monthlySet = monthly.ToHashSet();

        var rows = await (
            from gm in _db.GroupMemberships.AsNoTracking()
            join u in _db.Users.AsNoTracking() on gm.UserId equals u.Id
            join p in _db.PlayerProfiles.AsNoTracking() on u.Id equals p.UserId
            where gm.GroupId == groupId && gm.Status == MembershipStatus.Active
            orderby u.DisplayName
            select new
            {
                p.Id, u.DisplayName, u.Nickname, Phone = u.UserName ?? p.Phone ?? string.Empty,
                p.SkillRating, p.CanPlayGoalkeeper, p.GoalkeeperRating, p.PrimaryRole, u.AwaitingFirstAccess
            }
        ).ToListAsync(ct);

        return rows.Select(r => new GroupPlayerDto(
            r.Id,
            r.DisplayName,
            r.Nickname,
            PlayerDisplayName.Effective(r.DisplayName, r.Nickname),
            r.Phone,
            monthlySet.Contains(r.Id),
            r.SkillRating,
            r.CanPlayGoalkeeper,
            r.GoalkeeperRating,
            r.PrimaryRole.ToString(),
            r.AwaitingFirstAccess)).ToList();
    }

    public async Task<GroupPlayerDto> AddPlayerAsync(Guid userId, Guid groupId, AddPlayerRequest request, CancellationToken ct = default)
    {
        await AccessHelper.RequireMemberAsync(_db, userId, groupId, ct, adminOnly: true);

        var name = request.DisplayName?.Trim() ?? string.Empty;
        if (name.Length is < 2 or > 120)
            throw new DomainException("Informe o nome, com 2 a 120 caracteres.", "invalid_name");
        var phone = await RequireFreePhoneAsync(request.Phone, null);

        var user = new ApplicationUser
        {
            Id = Guid.NewGuid(),
            UserName = phone,
            PhoneNumber = phone,
            PhoneNumberConfirmed = true,
            DisplayName = name,
            IsActive = true,
            AwaitingFirstAccess = true
        };
        var profile = new PlayerProfile { Id = Guid.NewGuid(), UserId = user.Id, Phone = phone };
        _db.PlayerProfiles.Add(profile);
        _db.GroupMemberships.Add(new GroupMembership
        {
            Id = Guid.NewGuid(),
            GroupId = groupId,
            UserId = user.Id,
            Role = GroupRole.Player,
            Status = MembershipStatus.Active
        });
        AuditPlayer(groupId, userId, "player.added_by_admin", profile.Id);

        // O CreateAsync do Identity salva tudo junto: ou a conta sai completa, ou nada é gravado.
        await SaveAccountAsync(() => _users.CreateAsync(user));
        return await ToPlayerDtoAsync(groupId, profile, user, ct);
    }

    public async Task<GroupPlayerDto> SetPhoneAsync(Guid userId, Guid groupId, Guid playerProfileId, string? phone, CancellationToken ct = default)
    {
        var (profile, user) = await RequireGroupPlayerForAdminAsync(userId, groupId, playerProfileId, ct);
        // O celular é o login: trocar o de quem já entrou tiraria a conta da pessoa.
        if (!user.AwaitingFirstAccess)
            throw new ConflictException("Este jogador já entrou no app. O celular não pode mais ser trocado.", "already_activated");

        var normalized = await RequireFreePhoneAsync(phone, user.Id);
        profile.Phone = normalized;
        user.PhoneNumber = normalized;
        user.UserName = normalized;
        AuditPlayer(groupId, userId, "player.phone_changed_by_admin", profile.Id);
        await SaveAccountAsync(() => _users.UpdateAsync(user));
        return await ToPlayerDtoAsync(groupId, profile, user, ct);
    }

    private async Task<string> RequireFreePhoneAsync(string? raw, Guid? ownerId)
    {
        if (!PhoneNormalizer.TryNormalize(raw, out var phone, out var error))
            throw new DomainException(error, "invalid_phone");
        if (PhoneNormalizer.IsPlaceholder(phone))
            throw new DomainException("Celular inválido. Use DDD + número.", "invalid_phone");
        var existing = await _users.FindByNameAsync(phone);
        if (existing is not null && existing.Id != ownerId)
            throw PhoneInUse();
        return phone;
    }

    private static async Task SaveAccountAsync(Func<Task<IdentityResult>> save)
    {
        IdentityResult result;
        try
        {
            result = await save();
        }
        catch (DbUpdateException ex) when (ex is not DbUpdateConcurrencyException)
        {
            // Duas gravações ao mesmo tempo com o mesmo celular: o índice único recusa a segunda.
            throw PhoneInUse();
        }
        if (result.Succeeded) return;
        if (result.Errors.Any(e => e.Code == nameof(IdentityErrorDescriber.ConcurrencyFailure)))
            throw new ConflictException("O jogador mudou ao mesmo tempo. Atualize e tente de novo.", "player_conflict");
        throw new DomainException(string.Join(" ", result.Errors.Select(e => e.Description)));
    }

    private static ConflictException PhoneInUse() => new("Já existe uma conta com este celular.", "phone_in_use");

    /// <summary>Sem nome nem celular no registro: são dados pessoais.</summary>
    private void AuditPlayer(Guid groupId, Guid actorUserId, string action, Guid playerProfileId)
        => _db.AuditEntries.Add(new AuditEntry
        {
            Id = Guid.NewGuid(),
            GroupId = groupId,
            ActorUserId = actorUserId,
            Action = action,
            EntityType = nameof(PlayerProfile),
            EntityId = playerProfileId,
            PayloadJson = "{}"
        });

    public async Task<GroupPlayerDto> SetNicknameAsync(Guid userId, Guid groupId, Guid playerProfileId, string? nickname, CancellationToken ct = default)
    {
        var (profile, user) = await RequireGroupPlayerForAdminAsync(userId, groupId, playerProfileId, ct);

        var trimmed = string.IsNullOrWhiteSpace(nickname) ? null : nickname.Trim();
        if (trimmed is { Length: > 80 })
            throw new DomainException("Apelido deve ter no máximo 80 caracteres.");

        user.Nickname = trimmed;
        await _db.SaveChangesAsync(ct);
        return await ToPlayerDtoAsync(groupId, profile, user, ct);
    }

    public async Task<GroupPlayerDto> SetRatingsAsync(Guid userId, Guid groupId, Guid playerProfileId, SetRatingsRequest request, CancellationToken ct = default)
    {
        var (profile, user) = await RequireGroupPlayerForAdminAsync(userId, groupId, playerProfileId, ct);
        var wasGoalkeeper = profile.CanPlayGoalkeeper;
        TeamRole? primaryRole = request.PrimaryRole is null ? null : ParsePrimaryRole(request.PrimaryRole);
        PlayerRatings.Apply(profile, request.LineRating, request.CanPlayGoalkeeper, request.GoalkeeperRating, primaryRole);
        var promoted = false;
        if (wasGoalkeeper && !profile.CanPlayGoalkeeper)
            promoted = await RemoveFromGoalkeeperSlotsAsync(groupId, profile.Id, _clock.GetUtcNow(), ct);
        await _db.SaveChangesAsync(ct);
        if (promoted) _notifications?.SignalDispatcher();
        return await ToPlayerDtoAsync(groupId, profile, user, ct);
    }

    private async Task<bool> RemoveFromGoalkeeperSlotsAsync(Guid groupId, Guid playerProfileId, DateTimeOffset now, CancellationToken ct)
    {
        // SQLite não compara DateTimeOffset no banco; o filtro de data/status fica em memória.
        var groupMatches = await _db.Matches.Where(m => m.GroupId == groupId).ToListAsync(ct);
        var matches = groupMatches.Where(m => m.StartsAt >= now
            && m.Status is MatchStatus.RegistrationOpen or MatchStatus.RegistrationClosed or MatchStatus.Drawn).ToList();
        if (matches.Count == 0) return false;

        var autoPromote = await AutoPromoteAsync(groupId, ct);
        var matchIds = matches.Select(m => m.Id).ToList();
        var regs = await _db.MatchRegistrations.Where(r => matchIds.Contains(r.MatchId)).ToListAsync(ct);
        var anyPromoted = false;
        foreach (var match in matches)
        {
            var matchRegs = regs.Where(r => r.MatchId == match.Id).ToList();
            var affected = matchRegs.Where(r => r.PlayerProfileId == playerProfileId
                && r.Slot == TeamRole.Goalkeeper
                && r.Status is RegistrationStatus.Confirmed or RegistrationStatus.Waitlisted).ToList();
            if (affected.Count > 0)
            {
                var hadConfirmed = affected.Any(r => r.Status == RegistrationStatus.Confirmed);
                foreach (var reg in affected)
                {
                    reg.Status = RegistrationStatus.Removed;
                    reg.WaitlistPosition = null;
                    reg.ConfirmedAt = null;
                    reg.UpdatedAt = now;
                }
                if (hadConfirmed)
                {
                    IReadOnlyList<MatchRegistration> promoted = [];
                    if (autoPromote)
                        promoted = WaitlistLogic.Rebalance(matchRegs, match.GoalkeeperLimit, now, TeamRole.Goalkeeper);
                    else
                        WaitlistLogic.Renumber(WaitlistLogic.QueueOrder(matchRegs, TeamRole.Goalkeeper), now);
                    if (promoted.Count > 0)
                    {
                        anyPromoted = true;
                        if (_notifications is not null)
                            await _notifications.EnqueueWaitlistPromotedAsync(match.GroupId, match.Id,
                                promoted.Select(p => (p.Id, p.PlayerProfileId, p.ConfirmedAt ?? now)).ToList(), ct);
                    }
                    await DrawRosterGuard.InvalidateIfRosterChangedAsync(_db, match,
                        matchRegs.Where(r => r.Status == RegistrationStatus.Confirmed).Select(r => (r.PlayerProfileId, r.Slot)), ct);
                }
                else
                    WaitlistLogic.Renumber(WaitlistLogic.QueueOrder(matchRegs, TeamRole.Goalkeeper), now);
            }
            // A versão muda mesmo sem inscrição ativa do jogador: um join concorrente que leu a aptidão
            // antes da revogação falha no token de concorrência e relê o perfil já revogado.
            match.UpdatedAt = now;
            match.Version++;
        }
        return anyPromoted;
    }

    private async Task<bool> AutoPromoteAsync(Guid groupId, CancellationToken ct)
    {
        var json = await _db.FootballGroups.AsNoTracking().Where(g => g.Id == groupId).Select(g => g.SettingsJson).FirstOrDefaultAsync(ct);
        return GroupSettings.Parse(json).AutoPromoteWaitlist;
    }

    private static TeamRole ParsePrimaryRole(string value)
    {
        if (Enum.TryParse<TeamRole>(value.Trim(), ignoreCase: true, out var role) && Enum.IsDefined(role))
            return role;
        throw new DomainException("Função principal inválida.", "invalid_primary_role");
    }

    private async Task<(PlayerProfile Profile, ApplicationUser User)> RequireGroupPlayerForAdminAsync(
        Guid userId, Guid groupId, Guid playerProfileId, CancellationToken ct)
    {
        await AccessHelper.RequireMemberAsync(_db, userId, groupId, ct, adminOnly: true);

        var profile = await _db.PlayerProfiles.FirstOrDefaultAsync(p => p.Id == playerProfileId, ct)
            ?? throw new DomainException("Jogador não encontrado.");

        var inGroup = await _db.GroupMemberships.AnyAsync(
            m => m.GroupId == groupId && m.UserId == profile.UserId && m.Status == MembershipStatus.Active, ct);
        if (!inGroup)
            throw new ForbiddenException("Jogador não pertence a este grupo.");

        var user = await _db.Users.FirstOrDefaultAsync(u => u.Id == profile.UserId, ct)
            ?? throw new DomainException("Usuário não encontrado.");
        return (profile, user);
    }

    private async Task<GroupPlayerDto> ToPlayerDtoAsync(Guid groupId, PlayerProfile profile, ApplicationUser user, CancellationToken ct)
    {
        var isMonthly = await _db.MonthlyMemberships.AnyAsync(
            m => m.GroupId == groupId && m.PlayerProfileId == profile.Id && m.Status == MonthlyMembershipStatus.Active, ct);

        return new GroupPlayerDto(
            profile.Id,
            user.DisplayName,
            user.Nickname,
            PlayerDisplayName.Effective(user.DisplayName, user.Nickname),
            user.UserName ?? profile.Phone ?? string.Empty,
            isMonthly,
            profile.SkillRating,
            profile.CanPlayGoalkeeper,
            profile.GoalkeeperRating,
            profile.PrimaryRole.ToString(),
            user.AwaitingFirstAccess);
    }
}
