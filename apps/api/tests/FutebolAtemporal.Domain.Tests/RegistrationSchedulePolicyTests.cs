using FutebolAtemporal.Domain.Exceptions;
using FutebolAtemporal.Domain.Services;

namespace FutebolAtemporal.Domain.Tests;

/// <summary>registration-openings: agenda semanal (fuso America/Sao_Paulo, UTC-3 sem horário de verão).</summary>
public class RegistrationSchedulePolicyTests
{
    private static readonly TimeZoneInfo Sp = TimeZoneInfo.FindSystemTimeZoneById("America/Sao_Paulo");

    private static RegistrationScheduleSettings Quinta() => new()
    {
        Enabled = true, MatchDay = DayOfWeek.Thursday, MatchTime = "20:00", Location = "Arena Pombal", PlayerLimit = 14,
        MonthlyOpenDay = DayOfWeek.Tuesday, MonthlyOpenTime = "12:00", CasualOpenDay = DayOfWeek.Wednesday, CasualOpenTime = "12:00",
    };

    [Fact]
    public void Next_occurrence_from_friday_is_next_thursday_with_both_windows()
    {
        var now = new DateTimeOffset(2026, 12, 4, 12, 0, 0, TimeSpan.FromHours(-3)); // sexta
        var o = RegistrationSchedulePolicy.Next(Quinta(), Sp, now);
        Assert.Equal(new DateTimeOffset(2026, 12, 10, 23, 0, 0, TimeSpan.Zero), o.StartsAt);
        Assert.Equal(new DateTimeOffset(2026, 12, 8, 15, 0, 0, TimeSpan.Zero), o.MonthlyOpensAt);
        Assert.Equal(new DateTimeOffset(2026, 12, 9, 15, 0, 0, TimeSpan.Zero), o.CasualOpensAt);
        Assert.Equal("2026-12-10", o.LocalDate);
    }

    [Fact]
    public void Same_day_before_kickoff_is_today_and_at_kickoff_is_next_week()
    {
        var before = new DateTimeOffset(2026, 12, 10, 19, 59, 0, TimeSpan.FromHours(-3));
        Assert.Equal("2026-12-10", RegistrationSchedulePolicy.Next(Quinta(), Sp, before).LocalDate);
        var at = new DateTimeOffset(2026, 12, 10, 20, 0, 0, TimeSpan.FromHours(-3));
        Assert.Equal("2026-12-17", RegistrationSchedulePolicy.Next(Quinta(), Sp, at).LocalDate);
    }

    [Fact]
    public void Valid_schedule_passes()
        => RegistrationSchedulePolicy.Validate(Quinta());

    [Fact]
    public void Casual_before_monthly_is_rejected()
    {
        var s = Quinta();
        s.CasualOpenDay = DayOfWeek.Monday;
        var ex = Assert.Throws<DomainException>(() => RegistrationSchedulePolicy.Validate(s));
        Assert.Equal("invalid_registration_windows", ex.Code);
    }

    [Fact]
    public void Opening_after_kickoff_of_the_same_week_is_rejected()
    {
        var s = Quinta();
        s.CasualOpenDay = DayOfWeek.Thursday;
        s.CasualOpenTime = "21:00"; // depois das 20:00 da partida
        var ex = Assert.Throws<DomainException>(() => RegistrationSchedulePolicy.Validate(s));
        Assert.Equal("invalid_registration_windows", ex.Code);
    }

    [Fact]
    public void Monthly_friday_and_casual_saturday_after_thursday_kickoff_are_rejected()
    {
        var s = Quinta();
        s.MonthlyOpenDay = DayOfWeek.Friday;
        s.MonthlyOpenTime = "10:00";
        s.CasualOpenDay = DayOfWeek.Saturday;
        s.CasualOpenTime = "10:00";
        var ex = Assert.Throws<DomainException>(() => RegistrationSchedulePolicy.Validate(s));
        Assert.Equal("invalid_registration_windows", ex.Code);
    }

    [Fact]
    public void Monday_opening_before_thursday_kickoff_stays_valid_and_next_is_in_the_same_week()
    {
        var s = Quinta();
        s.MonthlyOpenDay = DayOfWeek.Monday;
        s.MonthlyOpenTime = "10:00";
        RegistrationSchedulePolicy.Validate(s);

        var now = new DateTimeOffset(2026, 12, 4, 12, 0, 0, TimeSpan.FromHours(-3)); // sexta
        var o = RegistrationSchedulePolicy.Next(s, Sp, now);
        Assert.Equal(new DateTimeOffset(2026, 12, 7, 13, 0, 0, TimeSpan.Zero), o.MonthlyOpensAt); // segunda 10h
        Assert.Equal(new DateTimeOffset(2026, 12, 10, 23, 0, 0, TimeSpan.Zero), o.StartsAt);
    }

    [Fact]
    public void Sunday_kickoff_with_monday_monthly_opening_is_valid()
    {
        var s = Quinta();
        s.MatchDay = DayOfWeek.Sunday;
        s.MonthlyOpenDay = DayOfWeek.Monday;
        s.MonthlyOpenTime = "10:00";
        RegistrationSchedulePolicy.Validate(s);
    }

    [Fact]
    public void Saturday_kickoff_with_monday_monthly_opening_is_valid()
    {
        var s = Quinta();
        s.MatchDay = DayOfWeek.Saturday;
        s.MonthlyOpenDay = DayOfWeek.Monday;
        s.MonthlyOpenTime = "10:00";
        RegistrationSchedulePolicy.Validate(s);
    }

    [Fact]
    public void Monday_kickoff_with_saturday_casual_opening_is_rejected()
    {
        var s = Quinta();
        s.MatchDay = DayOfWeek.Monday;
        s.MonthlyOpenDay = DayOfWeek.Monday;
        s.MonthlyOpenTime = "08:00";
        s.CasualOpenDay = DayOfWeek.Saturday;
        s.CasualOpenTime = "10:00";
        var ex = Assert.Throws<DomainException>(() => RegistrationSchedulePolicy.Validate(s));
        Assert.Equal("invalid_registration_windows", ex.Code);
    }

    [Fact]
    public void Monday_kickoff_with_monthly_and_casual_earlier_on_monday_is_valid()
    {
        var s = Quinta();
        s.MatchDay = DayOfWeek.Monday;
        s.MonthlyOpenDay = DayOfWeek.Monday;
        s.MonthlyOpenTime = "08:00";
        s.CasualOpenDay = DayOfWeek.Monday;
        s.CasualOpenTime = "10:00";
        RegistrationSchedulePolicy.Validate(s);
    }

    [Fact]
    public void Opening_at_the_exact_kickoff_minute_is_rejected()
    {
        var s = Quinta();
        s.CasualOpenDay = DayOfWeek.Thursday;
        s.CasualOpenTime = "20:00"; // mesmo instante do início da partida
        var ex = Assert.Throws<DomainException>(() => RegistrationSchedulePolicy.Validate(s));
        Assert.Equal("invalid_registration_windows", ex.Code);
    }

    [Fact]
    public void Next_for_sunday_kickoff_uses_openings_of_the_same_calendar_week()
    {
        var s = Quinta();
        s.MatchDay = DayOfWeek.Sunday;
        s.MonthlyOpenDay = DayOfWeek.Monday;
        s.MonthlyOpenTime = "10:00";
        RegistrationSchedulePolicy.Validate(s);

        var now = new DateTimeOffset(2026, 12, 4, 12, 0, 0, TimeSpan.FromHours(-3)); // sexta
        var o = RegistrationSchedulePolicy.Next(s, Sp, now);
        Assert.Equal(new DateTimeOffset(2026, 12, 6, 23, 0, 0, TimeSpan.Zero), o.StartsAt); // domingo 20h
        Assert.Equal(new DateTimeOffset(2026, 11, 30, 13, 0, 0, TimeSpan.Zero), o.MonthlyOpensAt); // segunda 10h
        Assert.Equal(new DateTimeOffset(2026, 12, 2, 15, 0, 0, TimeSpan.Zero), o.CasualOpensAt); // quarta 12h
    }

    [Theory]
    [InlineData("25:00")]
    [InlineData("12h")]
    [InlineData("")]
    public void Invalid_time_is_rejected(string time)
    {
        var s = Quinta();
        s.MonthlyOpenTime = time;
        Assert.Equal("invalid_schedule_time", Assert.Throws<DomainException>(() => RegistrationSchedulePolicy.Validate(s)).Code);
    }

    [Fact]
    public void Player_limit_below_two_is_rejected()
    {
        var s = Quinta();
        s.PlayerLimit = 1;
        Assert.Equal("invalid_player_limit", Assert.Throws<DomainException>(() => RegistrationSchedulePolicy.Validate(s)).Code);
    }

    [Fact]
    public void Settings_round_trip_through_group_settings_json_and_default_autopromote_is_on()
    {
        var g = GroupSettings.Parse("""{"defaultPlayerLimit":14}""");
        Assert.True(g.AutoPromoteWaitlist);
        Assert.Null(g.RegistrationSchedule);
        g.RegistrationSchedule = Quinta();
        var back = GroupSettings.Parse(g.ToJson());
        Assert.Equal(DayOfWeek.Thursday, back.RegistrationSchedule!.MatchDay);
        Assert.Equal("Arena Pombal", back.RegistrationSchedule.Location);
    }
}
