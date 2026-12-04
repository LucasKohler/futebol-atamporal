using System.Globalization;
using FutebolAtemporal.Domain.Exceptions;

namespace FutebolAtemporal.Domain.Services;

/// <summary>
/// Agenda semanal de aberturas do grupo (registration-openings). Dias = <see cref="DayOfWeek"/> (0 = domingo);
/// horários "HH:mm" no fuso do grupo. Cada abertura é a última ocorrência do seu dia/horário antes do início da partida.
/// </summary>
public sealed class RegistrationScheduleSettings
{
    public bool Enabled { get; set; }
    public DayOfWeek MatchDay { get; set; } = DayOfWeek.Thursday;
    public string MatchTime { get; set; } = "20:00";
    public string Location { get; set; } = string.Empty;
    public string? Title { get; set; }
    public int PlayerLimit { get; set; } = 14;
    public DayOfWeek MonthlyOpenDay { get; set; } = DayOfWeek.Tuesday;
    public string MonthlyOpenTime { get; set; } = "12:00";
    public DayOfWeek CasualOpenDay { get; set; } = DayOfWeek.Wednesday;
    public string CasualOpenTime { get; set; } = "12:00";
}

/// <summary>Uma ocorrência da agenda: início da partida, aberturas e a data local (chave de idempotência).</summary>
public sealed record ScheduleOccurrence(DateTimeOffset StartsAt, DateTimeOffset MonthlyOpensAt, DateTimeOffset CasualOpensAt, string LocalDate);

public static class RegistrationSchedulePolicy
{
    public const int MinPlayerLimit = 2;

    /// <summary>Até 4 dias antes da partida; 5-6 dias antes já é a abertura da semana anterior (depois do jogo).</summary>
    private const int MaxOpeningDaysBeforeMatch = 4;

    /// <summary>Valida a agenda; lança <see cref="DomainException"/> com código estável.</summary>
    public static void Validate(RegistrationScheduleSettings s)
    {
        if (!TryTime(s.MatchTime, out _) || !TryTime(s.MonthlyOpenTime, out _) || !TryTime(s.CasualOpenTime, out _))
            throw new DomainException("Informe horários no formato HH:mm.", "invalid_schedule_time");
        if (!Enum.IsDefined(s.MatchDay) || !Enum.IsDefined(s.MonthlyOpenDay) || !Enum.IsDefined(s.CasualOpenDay))
            throw new DomainException("Dia da semana inválido.", "invalid_schedule_day");
        if (s.PlayerLimit < MinPlayerLimit)
            throw new DomainException($"O limite de jogadores deve ser pelo menos {MinPlayerLimit}.", "invalid_player_limit");
        if (string.IsNullOrWhiteSpace(s.Location))
            throw new DomainException("Informe o local da partida.", "invalid_schedule_location");

        // Relativo a uma partida qualquer: mensalistas abrem antes dos avulsos, e os dois antes do início.
        // A abertura precisa cair nos dias que antecedem a partida (ou no próprio dia, mais cedo).
        // Uma ocorrência 5-6 dias antes seria a da semana anterior, ou seja, depois do jogo no ciclo semanal.
        var kickoff = new DateTime(2026, 1, 1).AddDays(((int)s.MatchDay - (int)new DateTime(2026, 1, 1).DayOfWeek + 7) % 7).Add(Parse(s.MatchTime));
        var monthlyDays = DaysBefore(kickoff.DayOfWeek, s.MonthlyOpenDay);
        var casualDays = DaysBefore(kickoff.DayOfWeek, s.CasualOpenDay);
        var monthly = kickoff.Date.AddDays(-monthlyDays).Add(Parse(s.MonthlyOpenTime));
        var casual = kickoff.Date.AddDays(-casualDays).Add(Parse(s.CasualOpenTime));
        if (monthlyDays > MaxOpeningDaysBeforeMatch || casualDays > MaxOpeningDaysBeforeMatch
            || monthly > kickoff || casual > kickoff || monthly >= casual)
            throw new DomainException("Os mensalistas abrem antes dos avulsos, e os dois antes do início da partida.", "invalid_registration_windows");
    }

    /// <summary>Primeira partida da agenda com início estritamente depois de <paramref name="after"/>.</summary>
    public static ScheduleOccurrence Next(RegistrationScheduleSettings s, TimeZoneInfo tz, DateTimeOffset after)
    {
        var localNow = TimeZoneInfo.ConvertTime(after, tz).DateTime;
        var matchTime = Parse(s.MatchTime);
        var daysAhead = ((int)s.MatchDay - (int)localNow.DayOfWeek + 7) % 7;
        var kickoff = localNow.Date.AddDays(daysAhead).Add(matchTime);
        if (ToUtc(kickoff, tz) <= after) kickoff = kickoff.AddDays(7);

        var monthly = LastBefore(kickoff, s.MonthlyOpenDay, Parse(s.MonthlyOpenTime));
        var casual = LastBefore(kickoff, s.CasualOpenDay, Parse(s.CasualOpenTime));
        return new ScheduleOccurrence(ToUtc(kickoff, tz), ToUtc(monthly, tz), ToUtc(casual, tz),
            kickoff.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture));
    }

    /// <summary>
    /// Dias a retroceder até a última ocorrência da abertura (0 = mesmo dia). 5-6 significa que a ocorrência
    /// fica na semana anterior, depois da partida no ciclo semanal.
    /// </summary>
    private static int DaysBefore(DayOfWeek kickoffDay, DayOfWeek openDay)
        => ((int)kickoffDay - (int)openDay + 7) % 7;

    /// <summary>Última ocorrência de dia/horário em ou antes de <paramref name="kickoff"/> (até 7 dias antes).</summary>
    private static DateTime LastBefore(DateTime kickoff, DayOfWeek day, TimeSpan time)
    {
        var candidate = kickoff.Date.AddDays(-DaysBefore(kickoff.DayOfWeek, day)).Add(time);
        return candidate > kickoff ? candidate.AddDays(-7) : candidate;
    }

    private static DateTimeOffset ToUtc(DateTime local, TimeZoneInfo tz)
    {
        var unspecified = DateTime.SpecifyKind(local, DateTimeKind.Unspecified);
        // Horário inexistente (início do horário de verão): avança uma hora.
        if (tz.IsInvalidTime(unspecified)) unspecified = unspecified.AddHours(1);
        return new DateTimeOffset(unspecified, tz.GetUtcOffset(unspecified)).ToUniversalTime();
    }

    private static TimeSpan Parse(string hhmm) => TryTime(hhmm, out var t) ? t : throw new DomainException("Horário inválido.", "invalid_schedule_time");

    private static bool TryTime(string? hhmm, out TimeSpan time)
        => TimeSpan.TryParseExact(hhmm, @"hh\:mm", CultureInfo.InvariantCulture, out time);
}
