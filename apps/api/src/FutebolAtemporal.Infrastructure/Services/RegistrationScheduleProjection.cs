using FutebolAtemporal.Domain.Entities;
using FutebolAtemporal.Domain.Enums;
using FutebolAtemporal.Domain.Exceptions;
using FutebolAtemporal.Domain.Services;
using FutebolAtemporal.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace FutebolAtemporal.Infrastructure.Services;

/// <summary>
/// deploy-custo-zero 2.2: próximo disparo efetivo do job do Cloud Scheduler, calculado a partir da agenda
/// salva (<see cref="GroupSettings.RegistrationSchedule"/>) e das partidas persistidas.
///
/// O alvo é a primeira janela pendente entre todos os grupos, interpretada no fuso do grupo e convertida
/// para UTC. Quando a ocorrência já tem partida materializada valem as janelas gravadas na partida
/// (inclusive as editadas depois), não o recálculo da política — e isso inclui a partida agendada que
/// continua pendente depois de a agenda do grupo ser desativada. Partida manual não arma aviso da agenda;
/// ela apenas bloqueia a materialização da ocorrência seguinte. Ocorrências já persistidas (abertas,
/// concluídas ou canceladas) não são projetadas de novo: a política avança para a próxima. Nenhuma
/// janela pendente significa job pausado.
///
/// O cron do Cloud Scheduler tem precisão de um minuto: uma janela vencida ou com segundos é armada para o
/// próximo minuto, nunca para um instante passado. Empates são resolvidos de forma determinística para que
/// a mesma agenda gere sempre o mesmo alvo.
/// </summary>
public sealed record RegistrationScheduleFireTarget(
    DateTimeOffset FireAt,
    Guid GroupId,
    string Window,
    Guid? MatchId,
    string? ScheduleLocalDate)
{
    public const string MonthlyWindow = "monthly";
    public const string CasualWindow = "casual";

    /// <summary>Cron UTC de 5 campos (minuto hora dia mês *) do instante do disparo.</summary>
    public string Cron
    {
        get
        {
            var utc = FireAt.ToUniversalTime();
            return FormattableString.Invariant($"{utc.Minute} {utc.Hour} {utc.Day} {utc.Month} *");
        }
    }
}

public interface IRegistrationScheduleProjection
{
    /// <summary>
    /// Próxima janela pendente de todos os grupos, ou <c>null</c> quando não há disparo elegível
    /// (o job deve ficar pausado). Janelas de partidas agendadas valem mesmo com a agenda do grupo
    /// desativada; a agenda ativa só é exigida para materializar a ocorrência seguinte. Leitura pura:
    /// não materializa partidas nem persiste marcadores.
    /// </summary>
    Task<RegistrationScheduleFireTarget?> NextAsync(CancellationToken ct = default);
}

public sealed class RegistrationScheduleProjection(
    AppDbContext db,
    TimeProvider clock,
    ILogger<RegistrationScheduleProjection> logger) : IRegistrationScheduleProjection
{
    /// <summary>Salto máximo de ocorrências já persistidas antes de desistir (cinco anos semanais).</summary>
    private const int MaxOccurrencesAhead = 260;

    public async Task<RegistrationScheduleFireTarget?> NextAsync(CancellationToken ct = default)
    {
        var now = clock.GetUtcNow();

        var groups = await db.FootballGroups.AsNoTracking()
            .Select(group => new { group.Id, group.TimeZoneId, group.SettingsJson })
            .ToListAsync(ct);

        // Partidas em andamento/futuras bloqueiam a materialização da ocorrência seguinte, mesmo as
        // criadas à mão (ScheduleLocalDate nulo), exatamente como em EnsureNextMatchAsync.
        var openMatches = await db.Matches.AsNoTracking()
            .Where(match => match.Status != MatchStatus.Completed && match.Status != MatchStatus.Cancelled)
            .ToListAsync(ct);
        var openByGroup = openMatches
            .GroupBy(match => match.GroupId)
            .ToDictionary(group => group.Key, group => group.ToList());

        // Ocorrências que já viraram partida não voltam a ser projetadas pela política.
        var scheduledDates = await db.Matches.AsNoTracking()
            .Where(match => match.ScheduleLocalDate != null)
            .Select(match => new { match.GroupId, match.ScheduleLocalDate })
            .ToListAsync(ct);
        var scheduledByGroup = scheduledDates
            .GroupBy(match => match.GroupId)
            .ToDictionary(
                group => group.Key,
                group => group.Select(match => match.ScheduleLocalDate!).ToHashSet(StringComparer.Ordinal));

        RegistrationScheduleFireTarget? next = null;
        foreach (var group in groups)
        {
            // Agenda desativada ou inválida não materializa ocorrência nova, mas uma partida já
            // agendada continua com as janelas persistidas: NotifyDueOpeningsAsync só olha a partida.
            var activeSchedule = ReadActiveSchedule(group.SettingsJson, group.Id);

            openByGroup.TryGetValue(group.Id, out var matches);
            scheduledByGroup.TryGetValue(group.Id, out var dates);

            var candidate = Project(
                group.Id,
                activeSchedule,
                TimeZoneOf(group.TimeZoneId),
                matches ?? new List<Match>(),
                dates ?? new HashSet<string>(StringComparer.Ordinal),
                now);
            if (candidate is null) continue;

            if (next is null || IsEarlier(candidate, next)) next = candidate;
        }

        return next;
    }

    private RegistrationScheduleFireTarget? Project(
        Guid groupId,
        RegistrationScheduleSettings? activeSchedule,
        TimeZoneInfo timeZone,
        IReadOnlyList<Match> openMatches,
        IReadOnlySet<string> persistedDates,
        DateTimeOffset now)
    {
        // Janela pendente de partida já agendada (ScheduleLocalDate preenchida): continua valendo
        // mesmo se a agenda do grupo for desativada depois da materialização, porque o aviso das
        // janelas vencidas lê apenas a partida. Partida manual (ScheduleLocalDate nula) não recebe
        // aviso da agenda — ela só bloqueia a materialização da ocorrência seguinte.
        var pending = new List<RegistrationScheduleFireTarget>();
        foreach (var match in openMatches)
        {
            if (match.Status != MatchStatus.RegistrationOpen || match.ScheduleLocalDate is null) continue;
            AddPending(pending, groupId, match, match.MonthlyRegistrationOpensAt, match.MonthlyOpenNotifiedAt,
                RegistrationScheduleFireTarget.MonthlyWindow, now);
            AddPending(pending, groupId, match, match.CasualRegistrationOpensAt, match.CasualOpenNotifiedAt,
                RegistrationScheduleFireTarget.CasualWindow, now);
        }

        if (pending.Count > 0) return Earliest(pending);

        // Sem janela pendente: só existe próximo disparo se uma nova ocorrência ainda pode ser
        // materializada — agenda ativa e válida e nenhuma partida aberta (manual ou agendada).
        if (activeSchedule is null || openMatches.Count > 0) return null;

        // A próxima ocorrência da política pode ser materializada agora. Se ela já existe
        // (concluída ou cancelada), avança até a primeira ocorrência ainda sem partida.
        var cursor = now;
        for (var attempt = 0; attempt < MaxOccurrencesAhead; attempt++)
        {
            var occurrence = RegistrationSchedulePolicy.Next(activeSchedule, timeZone, cursor);
            if (persistedDates.Contains(occurrence.LocalDate))
            {
                cursor = occurrence.StartsAt;
                continue;
            }

            var candidates = new[]
            {
                new RegistrationScheduleFireTarget(
                    EffectiveFireAt(occurrence.MonthlyOpensAt, now), groupId,
                    RegistrationScheduleFireTarget.MonthlyWindow, null, occurrence.LocalDate),
                new RegistrationScheduleFireTarget(
                    EffectiveFireAt(occurrence.CasualOpensAt, now), groupId,
                    RegistrationScheduleFireTarget.CasualWindow, null, occurrence.LocalDate),
            };
            return Earliest(candidates);
        }

        return null;
    }

    private static void AddPending(
        ICollection<RegistrationScheduleFireTarget> pending,
        Guid groupId,
        Match match,
        DateTimeOffset? opensAt,
        DateTimeOffset? notifiedAt,
        string window,
        DateTimeOffset now)
    {
        if (notifiedAt is not null || opensAt is null) return;
        pending.Add(new RegistrationScheduleFireTarget(
            EffectiveFireAt(opensAt.Value, now), groupId, window, match.Id, match.ScheduleLocalDate));
    }

    private RegistrationScheduleSettings? ReadActiveSchedule(string settingsJson, Guid groupId)
    {
        var schedule = GroupSettings.Parse(settingsJson).RegistrationSchedule;
        if (schedule is not { Enabled: true }) return null;

        try
        {
            RegistrationSchedulePolicy.Validate(schedule);
            return schedule;
        }
        catch (DomainException ex)
        {
            // Agenda antiga inválida não pode derrubar o ciclo do Scheduler: ela deixa de materializar
            // ocorrência nova, mas as janelas já persistidas de partidas agendadas continuam valendo.
            logger.LogWarning(
                "Agenda do grupo {GroupId} inválida para projetar o próximo disparo ({Code}).", groupId, ex.Code);
            return null;
        }
    }

    /// <summary>
    /// Instante efetivo do disparo: o próprio instante da janela quando ela cai num minuto cheio e ainda
    /// está no futuro; caso contrário o próximo minuto (o cron não representa segundos nem o passado).
    /// </summary>
    private static DateTimeOffset EffectiveFireAt(DateTimeOffset opensAt, DateTimeOffset now)
    {
        if (opensAt <= now) return NextMinuteAfter(now);

        var utc = opensAt.ToUniversalTime();
        var ticksIntoMinute = utc.Ticks % TimeSpan.TicksPerMinute;
        return ticksIntoMinute == 0 ? utc : utc.AddTicks(TimeSpan.TicksPerMinute - ticksIntoMinute);
    }

    private static DateTimeOffset NextMinuteAfter(DateTimeOffset now)
    {
        var utc = now.ToUniversalTime();
        var ticksIntoMinute = utc.Ticks % TimeSpan.TicksPerMinute;
        return utc.AddTicks(-ticksIntoMinute).AddMinutes(1);
    }

    private static RegistrationScheduleFireTarget? Earliest(IReadOnlyList<RegistrationScheduleFireTarget> candidates)
    {
        RegistrationScheduleFireTarget? earliest = null;
        foreach (var candidate in candidates)
        {
            if (earliest is null || IsEarlier(candidate, earliest)) earliest = candidate;
        }

        return earliest;
    }

    /// <summary>Empate entre grupos/janelas: grupo, depois mensalistas antes de avulsos, depois partida.</summary>
    private static bool IsEarlier(RegistrationScheduleFireTarget candidate, RegistrationScheduleFireTarget current)
    {
        var byInstant = candidate.FireAt.CompareTo(current.FireAt);
        if (byInstant != 0) return byInstant < 0;

        var byGroup = candidate.GroupId.CompareTo(current.GroupId);
        if (byGroup != 0) return byGroup < 0;

        var byWindow = WindowRank(candidate.Window).CompareTo(WindowRank(current.Window));
        if (byWindow != 0) return byWindow < 0;

        return Nullable.Compare(candidate.MatchId, current.MatchId) < 0;
    }

    private static int WindowRank(string window)
        => window == RegistrationScheduleFireTarget.MonthlyWindow ? 0 : 1;

    private static TimeZoneInfo TimeZoneOf(string timeZoneId)
    {
        try
        {
            return TimeZoneInfo.FindSystemTimeZoneById(timeZoneId);
        }
        catch (TimeZoneNotFoundException)
        {
            return TimeZoneInfo.Utc;
        }
        catch (InvalidTimeZoneException)
        {
            return TimeZoneInfo.Utc;
        }
    }
}
