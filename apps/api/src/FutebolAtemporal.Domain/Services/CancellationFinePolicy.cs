using System.Globalization;
using FutebolAtemporal.Domain.Enums;
using FutebolAtemporal.Domain.Exceptions;

namespace FutebolAtemporal.Domain.Services;

/// <summary>cancellation-fine: configuração do grupo (dentro de <see cref="GroupSettings"/>).</summary>
public sealed class CancellationFineSettings
{
    public bool Enabled { get; set; }
    /// <summary>Horário-limite sem multa no dia da partida ("HH:mm", fuso do grupo).</summary>
    public string DeadlineTime { get; set; } = "17:00";
    public decimal Amount { get; set; } = 15m;
}

/// <summary>
/// cancellation-fine: quem sai por conta própria da lista confirmada no dia da partida, depois do horário-limite,
/// recebe multa (mensalistas também). Fila, remoção pelo admin, partida cancelada ou multa inativa: sem multa.
/// </summary>
public static class CancellationFinePolicy
{
    public static void Validate(CancellationFineSettings s)
    {
        if (!TimeSpan.TryParseExact(s.DeadlineTime, @"hh\:mm", CultureInfo.InvariantCulture, out _))
            throw new DomainException("Informe o horário-limite no formato HH:mm.", "invalid_fine_deadline");
        if (s.Amount < 0 || decimal.Round(s.Amount, 2) != s.Amount)
            throw new DomainException("A multa deve ser um valor em reais maior ou igual a zero, com até 2 casas.", "invalid_fine_amount");
    }

    /// <summary>Valor da multa se o jogador sair agora; null quando não há multa.</summary>
    public static decimal? FineFor(
        CancellationFineSettings? s, TimeZoneInfo tz, DateTimeOffset matchStartsAt, MatchStatus matchStatus,
        RegistrationStatus leavingFrom, bool selfLeave, DateTimeOffset now)
    {
        if (s is not { Enabled: true } || s.Amount <= 0) return null;
        if (!selfLeave || leavingFrom != RegistrationStatus.Confirmed) return null;
        if (matchStatus is MatchStatus.Cancelled or MatchStatus.Completed) return null;
        if (!TimeSpan.TryParseExact(s.DeadlineTime, @"hh\:mm", CultureInfo.InvariantCulture, out var deadline)) return null;

        var localNow = TimeZoneInfo.ConvertTime(now, tz);
        var localMatch = TimeZoneInfo.ConvertTime(matchStartsAt, tz);
        if (localNow.Date != localMatch.Date) return null;
        return localNow.TimeOfDay >= deadline ? s.Amount : null;
    }

    /// <summary>Vencimento: 23:59:59 do dia da partida no fuso do grupo.</summary>
    public static DateTimeOffset DueAt(TimeZoneInfo tz, DateTimeOffset matchStartsAt)
    {
        var local = TimeZoneInfo.ConvertTime(matchStartsAt, tz).Date.AddDays(1).AddSeconds(-1);
        return new DateTimeOffset(local, tz.GetUtcOffset(local)).ToUniversalTime();
    }
}
