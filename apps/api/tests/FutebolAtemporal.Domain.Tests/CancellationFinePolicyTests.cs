using FutebolAtemporal.Domain.Enums;
using FutebolAtemporal.Domain.Exceptions;
using FutebolAtemporal.Domain.Services;

namespace FutebolAtemporal.Domain.Tests;

/// <summary>cancellation-fine: limite 17:00, multa R$ 15,00, partida quinta 20:00 (São Paulo).</summary>
public class CancellationFinePolicyTests
{
    private static readonly TimeZoneInfo Sp = TimeZoneInfo.FindSystemTimeZoneById("America/Sao_Paulo");
    private static readonly DateTimeOffset Kickoff = new(2026, 12, 10, 20, 0, 0, TimeSpan.FromHours(-3));
    private static CancellationFineSettings On() => new() { Enabled = true, DeadlineTime = "17:00", Amount = 15m };
    private static DateTimeOffset At(int day, int h, int m) => new(2026, 12, day, h, m, 0, TimeSpan.FromHours(-3));

    private static decimal? Fine(DateTimeOffset now, CancellationFineSettings? s = null, RegistrationStatus from = RegistrationStatus.Confirmed,
        bool self = true, MatchStatus status = MatchStatus.RegistrationOpen)
        => CancellationFinePolicy.FineFor(s ?? On(), Sp, Kickoff, status, from, self, now);

    [Fact] public void After_deadline_on_match_day_fines() => Assert.Equal(15m, Fine(At(10, 17, 30)));
    [Fact] public void Exactly_at_deadline_fines() => Assert.Equal(15m, Fine(At(10, 17, 0)));
    [Fact] public void Before_deadline_does_not_fine() => Assert.Null(Fine(At(10, 16, 59)));
    [Fact] public void Day_before_does_not_fine() => Assert.Null(Fine(At(9, 23, 0)));
    [Fact] public void Leaving_from_waitlist_does_not_fine() => Assert.Null(Fine(At(10, 18, 0), from: RegistrationStatus.Waitlisted));
    [Fact] public void Admin_removal_does_not_fine() => Assert.Null(Fine(At(10, 18, 0), self: false));
    [Fact] public void Cancelled_match_does_not_fine() => Assert.Null(Fine(At(10, 18, 0), status: MatchStatus.Cancelled));
    [Fact] public void Disabled_does_not_fine() => Assert.Null(Fine(At(10, 18, 0), new CancellationFineSettings { Enabled = false, DeadlineTime = "17:00", Amount = 15m }));

    [Fact]
    public void Due_at_end_of_match_day_local()
        => Assert.Equal(new DateTimeOffset(2026, 12, 11, 2, 59, 59, TimeSpan.Zero), CancellationFinePolicy.DueAt(Sp, Kickoff));

    [Theory]
    [InlineData(-5)]
    [InlineData(15.555)]
    public void Invalid_amount_is_rejected(double amount)
        => Assert.Equal("invalid_fine_amount", Assert.Throws<DomainException>(() =>
            CancellationFinePolicy.Validate(new CancellationFineSettings { Enabled = true, DeadlineTime = "17:00", Amount = (decimal)amount })).Code);

    [Fact]
    public void Invalid_deadline_is_rejected()
        => Assert.Equal("invalid_fine_deadline", Assert.Throws<DomainException>(() =>
            CancellationFinePolicy.Validate(new CancellationFineSettings { Enabled = true, DeadlineTime = "5pm", Amount = 15m })).Code);

    [Fact]
    public void Default_settings_are_off()
        => Assert.False(GroupSettings.Parse("{}").CancellationFine.Enabled);
}
