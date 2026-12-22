using FutebolAtemporal.Domain.Entities;
using FutebolAtemporal.Domain.Enums;
using FutebolAtemporal.Domain.Exceptions;
using FutebolAtemporal.Domain.Services;

namespace FutebolAtemporal.Domain.Tests;

public class WaitlistLogicTests
{
    private static readonly DateTimeOffset T0 = new(2026, 12, 20, 12, 0, 0, TimeSpan.Zero);

    private static MatchRegistration Reg(TeamRole slot, RegistrationStatus status, int? position = null, int minute = 0) => new()
    {
        Id = Guid.NewGuid(),
        PlayerProfileId = Guid.NewGuid(),
        Slot = slot,
        Status = status,
        WaitlistPosition = position,
        CreatedAt = T0.AddMinutes(minute)
    };

    [Fact]
    public void New_entities_and_group_settings_use_the_new_role_and_limit_defaults()
    {
        var profile = new PlayerProfile();
        var match = new Match();
        var registration = new MatchRegistration();
        var settings = new GroupSettings();
        var parsed = GroupSettings.Parse("{}");

        Assert.Equal(TeamRole.Line, profile.PrimaryRole);
        Assert.Equal(21, match.PlayerLimit);
        Assert.Equal(4, match.GoalkeeperLimit);
        Assert.Equal(TeamRole.Line, registration.Slot);
        Assert.Equal(21, settings.DefaultPlayerLimit);
        Assert.Equal(4, settings.DefaultGoalkeeperLimit);
        Assert.Equal(21, parsed.DefaultPlayerLimit);
        Assert.Equal(4, parsed.DefaultGoalkeeperLimit);
    }

    [Fact]
    public void Primary_role_goalkeeper_requires_aptitude_via_domain_methods()
    {
        // Propriedades auto-implementadas: qualquer ordem de inicialização/materialização é válida.
        var profile = new PlayerProfile { PrimaryRole = TeamRole.Goalkeeper, CanPlayGoalkeeper = true };
        Assert.Equal(TeamRole.Goalkeeper, profile.PrimaryRole);
        Assert.True(profile.CanPlayGoalkeeper);

        var reversed = new PlayerProfile { CanPlayGoalkeeper = true, PrimaryRole = TeamRole.Goalkeeper };
        Assert.Equal(TeamRole.Goalkeeper, reversed.PrimaryRole);

        var invalid = new PlayerProfile();
        var ex = Assert.Throws<DomainException>(() => invalid.SetPrimaryRole(TeamRole.Goalkeeper));
        Assert.Contains("apto", ex.Message);
        Assert.Equal(TeamRole.Line, invalid.PrimaryRole);

        invalid.CanPlayGoalkeeper = true;
        invalid.SetPrimaryRole(TeamRole.Goalkeeper);
        Assert.Equal(TeamRole.Goalkeeper, invalid.PrimaryRole);

        var applyInvalid = new PlayerProfile();
        var applyEx = Assert.Throws<DomainException>(() => PlayerRatings.Apply(
            applyInvalid, 6m, canPlayGoalkeeper: false, goalkeeperRating: null, primaryRole: TeamRole.Goalkeeper));
        Assert.Contains("apto", applyEx.Message);
        Assert.Equal(TeamRole.Line, applyInvalid.PrimaryRole);
        Assert.False(applyInvalid.CanPlayGoalkeeper);
        Assert.Equal(5m, applyInvalid.SkillRating);

        PlayerRatings.Apply(profile, 6m, canPlayGoalkeeper: false, goalkeeperRating: null);
        Assert.False(profile.CanPlayGoalkeeper);
        Assert.Equal(TeamRole.Line, profile.PrimaryRole);

        PlayerRatings.Apply(profile, 7m, canPlayGoalkeeper: true, goalkeeperRating: 8m, primaryRole: TeamRole.Goalkeeper);
        Assert.True(profile.CanPlayGoalkeeper);
        Assert.Equal(TeamRole.Goalkeeper, profile.PrimaryRole);
        Assert.Equal(7m, profile.SkillRating);
        Assert.Equal(8m, profile.GoalkeeperRating);
    }

    [Fact]
    public void Set_position_reorders_only_the_queue_of_the_registration_slot()
    {
        var line1 = Reg(TeamRole.Line, RegistrationStatus.Waitlisted, 1, minute: 1);
        var line2 = Reg(TeamRole.Line, RegistrationStatus.Waitlisted, 2, minute: 2);
        var gk1 = Reg(TeamRole.Goalkeeper, RegistrationStatus.Waitlisted, 1, minute: 3);
        var gk2 = Reg(TeamRole.Goalkeeper, RegistrationStatus.Waitlisted, 2, minute: 4);
        var regs = new List<MatchRegistration> { line1, line2, gk1, gk2 };

        WaitlistLogic.SetPosition(regs, gk2, 1, T0);

        Assert.Equal(1, gk2.WaitlistPosition);
        Assert.Equal(2, gk1.WaitlistPosition);
        Assert.Equal(1, line1.WaitlistPosition);
        Assert.Equal(2, line2.WaitlistPosition);

        WaitlistLogic.SetPosition(regs, line2, 1, T0);

        Assert.Equal(1, line2.WaitlistPosition);
        Assert.Equal(2, line1.WaitlistPosition);
        Assert.Equal(1, gk2.WaitlistPosition);
        Assert.Equal(2, gk1.WaitlistPosition);
    }

    [Fact]
    public void Set_position_validates_the_target_against_only_the_same_slot_queue()
    {
        var line = Reg(TeamRole.Line, RegistrationStatus.Waitlisted, 1, minute: 1);
        var gk1 = Reg(TeamRole.Goalkeeper, RegistrationStatus.Waitlisted, 1, minute: 2);
        var gk2 = Reg(TeamRole.Goalkeeper, RegistrationStatus.Waitlisted, 2, minute: 3);
        var regs = new List<MatchRegistration> { line, gk1, gk2 };

        // Só existe a própria linha na fila de linha (os dois goleiros não contam): posição 1 vale, 2 não.
        WaitlistLogic.SetPosition(regs, line, 1, T0);
        Assert.Equal(1, line.WaitlistPosition);

        var ex = Assert.Throws<DomainException>(() => WaitlistLogic.SetPosition(regs, line, 2, T0));
        Assert.Contains("Posição da fila inválida", ex.Message);
    }

    [Fact]
    public void Rebalance_for_line_never_promotes_or_renumbers_goalkeeper_waitlist()
    {
        var confirmedLine = Reg(TeamRole.Line, RegistrationStatus.Confirmed);
        var line1 = Reg(TeamRole.Line, RegistrationStatus.Waitlisted, 1, minute: 1);
        var line2 = Reg(TeamRole.Line, RegistrationStatus.Waitlisted, 2, minute: 2);
        var gk1 = Reg(TeamRole.Goalkeeper, RegistrationStatus.Waitlisted, 1, minute: 3);
        var gk2 = Reg(TeamRole.Goalkeeper, RegistrationStatus.Waitlisted, 2, minute: 4);
        var regs = new List<MatchRegistration> { confirmedLine, line1, line2, gk1, gk2 };

        var promoted = WaitlistLogic.Rebalance(regs, playerLimit: 2, T0, TeamRole.Line);

        Assert.Equal([line1], promoted);
        Assert.Equal(RegistrationStatus.Confirmed, line1.Status);
        Assert.Equal(RegistrationStatus.Waitlisted, line2.Status);
        Assert.Equal(1, line2.WaitlistPosition);
        Assert.Equal(RegistrationStatus.Waitlisted, gk1.Status);
        Assert.Equal(RegistrationStatus.Waitlisted, gk2.Status);
        Assert.Equal(1, gk1.WaitlistPosition);
        Assert.Equal(2, gk2.WaitlistPosition);
        Assert.Equal(2, regs.Count(r => r.Status == RegistrationStatus.Confirmed));
    }

    [Fact]
    public void Rebalance_for_goalkeeper_never_promotes_or_renumbers_line_waitlist()
    {
        var confirmedGk = Reg(TeamRole.Goalkeeper, RegistrationStatus.Confirmed);
        var gk1 = Reg(TeamRole.Goalkeeper, RegistrationStatus.Waitlisted, 1, minute: 1);
        var gk2 = Reg(TeamRole.Goalkeeper, RegistrationStatus.Waitlisted, 2, minute: 2);
        var line1 = Reg(TeamRole.Line, RegistrationStatus.Waitlisted, 1, minute: 3);
        var line2 = Reg(TeamRole.Line, RegistrationStatus.Waitlisted, 2, minute: 4);
        var regs = new List<MatchRegistration> { confirmedGk, gk1, gk2, line1, line2 };

        var promoted = WaitlistLogic.Rebalance(regs, playerLimit: 2, T0, TeamRole.Goalkeeper);

        Assert.Equal([gk1], promoted);
        Assert.Equal(RegistrationStatus.Confirmed, gk1.Status);
        Assert.Equal(1, gk2.WaitlistPosition);
        Assert.Equal(RegistrationStatus.Waitlisted, line1.Status);
        Assert.Equal(RegistrationStatus.Waitlisted, line2.Status);
        Assert.Equal(1, line1.WaitlistPosition);
        Assert.Equal(2, line2.WaitlistPosition);
        Assert.Equal(2, regs.Count(r => r.Status == RegistrationStatus.Confirmed));
    }

    [Fact]
    public void Rebalance_of_a_slot_ignores_confirmed_players_from_the_other_slot()
    {
        var confirmedLine = Reg(TeamRole.Line, RegistrationStatus.Confirmed);
        var lineWaiting = Reg(TeamRole.Line, RegistrationStatus.Waitlisted, 1, minute: 1);
        var gkWaiting = Reg(TeamRole.Goalkeeper, RegistrationStatus.Waitlisted, 1, minute: 2);
        var regs = new List<MatchRegistration> { confirmedLine, lineWaiting, gkWaiting };

        // A linha já está no limite (1 confirmado de linha), mas o goleiro tem vaga própria.
        var promotedForGoalkeeper = WaitlistLogic.Rebalance(regs, playerLimit: 1, T0, TeamRole.Goalkeeper);
        Assert.Equal([gkWaiting], promotedForGoalkeeper);
        Assert.Equal(RegistrationStatus.Waitlisted, lineWaiting.Status);
        Assert.Equal(1, lineWaiting.WaitlistPosition);

        // Limite de linha cheio: não promove ninguém da fila de linha.
        var promotedForLine = WaitlistLogic.Rebalance(regs, playerLimit: 1, T0, TeamRole.Line);
        Assert.Empty(promotedForLine);
        Assert.Equal(RegistrationStatus.Waitlisted, lineWaiting.Status);
        Assert.Equal(1, lineWaiting.WaitlistPosition);
    }

    [Fact]
    public void Rebalance_without_slot_keeps_legacy_all_slots_signature()
    {
        var confirmed = Reg(TeamRole.Line, RegistrationStatus.Confirmed);
        var lineWaiting = Reg(TeamRole.Line, RegistrationStatus.Waitlisted, 1, minute: 1);
        var gkWaiting = Reg(TeamRole.Goalkeeper, RegistrationStatus.Waitlisted, 2, minute: 2);
        var regs = new List<MatchRegistration> { confirmed, lineWaiting, gkWaiting };

        var promoted = WaitlistLogic.Rebalance(regs, playerLimit: 3, T0);

        Assert.Equal([lineWaiting, gkWaiting], promoted);
        Assert.Equal(3, regs.Count(r => r.Status == RegistrationStatus.Confirmed));
    }
}
