using FutebolAtemporal.Application.Abstractions;
using FutebolAtemporal.Application.Auth;
using FutebolAtemporal.Domain.Entities;
using FutebolAtemporal.Domain.Enums;
using FutebolAtemporal.Domain.Exceptions;
using FutebolAtemporal.Domain.Services;
using FutebolAtemporal.Infrastructure.Identity;
using FutebolAtemporal.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace FutebolAtemporal.Infrastructure.Services;

public sealed class GroupQueryService : IGroupQueryService
{
    private readonly AppDbContext _db;
    private readonly TimeProvider _clock;

    public GroupQueryService(AppDbContext db, TimeProvider? clock = null)
    {
        _db = db;
        _clock = clock ?? TimeProvider.System;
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
                p.SkillRating, p.CanPlayGoalkeeper, p.GoalkeeperRating, p.PrimaryRole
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
            r.PrimaryRole.ToString())).ToList();
    }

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
        if (wasGoalkeeper && !profile.CanPlayGoalkeeper)
            await RemoveFromGoalkeeperSlotsAsync(groupId, profile.Id, _clock.GetUtcNow(), ct);
        await _db.SaveChangesAsync(ct);
        return await ToPlayerDtoAsync(groupId, profile, user, ct);
    }

    private async Task RemoveFromGoalkeeperSlotsAsync(Guid groupId, Guid playerProfileId, DateTimeOffset now, CancellationToken ct)
    {
        // SQLite não compara DateTimeOffset no banco; o filtro de data/status fica em memória.
        var groupMatches = await _db.Matches.Where(m => m.GroupId == groupId).ToListAsync(ct);
        var matches = groupMatches.Where(m => m.StartsAt >= now
            && m.Status is MatchStatus.RegistrationOpen or MatchStatus.RegistrationClosed or MatchStatus.Drawn).ToList();
        if (matches.Count == 0) return;

        var matchIds = matches.Select(m => m.Id).ToList();
        var regs = await _db.MatchRegistrations.Where(r => matchIds.Contains(r.MatchId)).ToListAsync(ct);
        foreach (var match in matches)
        {
            var matchRegs = regs.Where(r => r.MatchId == match.Id).ToList();
            var affected = matchRegs.Where(r => r.PlayerProfileId == playerProfileId
                && r.Slot == TeamRole.Goalkeeper
                && r.Status is RegistrationStatus.Confirmed or RegistrationStatus.Waitlisted).ToList();
            if (affected.Count == 0) continue;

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
                WaitlistLogic.Rebalance(matchRegs, match.GoalkeeperLimit, now, TeamRole.Goalkeeper);
                await DrawRosterGuard.InvalidateIfRosterChangedAsync(_db, match,
                    matchRegs.Where(r => r.Status == RegistrationStatus.Confirmed).Select(r => (r.PlayerProfileId, r.Slot)), ct);
            }
            else
                WaitlistLogic.Renumber(WaitlistLogic.QueueOrder(matchRegs, TeamRole.Goalkeeper), now);
            match.UpdatedAt = now;
            match.Version++;
        }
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
            profile.PrimaryRole.ToString());
    }
}
