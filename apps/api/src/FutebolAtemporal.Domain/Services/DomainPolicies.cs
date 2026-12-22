using System.Text.Json;
using FutebolAtemporal.Domain.Entities;
using FutebolAtemporal.Domain.Enums;
using FutebolAtemporal.Domain.Exceptions;

namespace FutebolAtemporal.Domain.Services;

public sealed class GroupSettings
{
    public int DefaultPlayerLimit { get; set; } = 21;
    public int DefaultGoalkeeperLimit { get; set; } = 4;
    public int TeamCount { get; set; } = 2;
    public decimal DefaultMonthlyFee { get; set; } = 150m;
    public decimal DefaultMatchDayFee { get; set; } = 25m;
    public int PixExpirationMinutes { get; set; } = 60;

    /// <summary>registration-openings: com true (padrão) o 1º da fila entra ao abrir vaga; com false a vaga fica livre.</summary>
    public bool AutoPromoteWaitlist { get; set; } = true;

    /// <summary>registration-openings: agenda semanal de aberturas (null = nunca configurada).</summary>
    public RegistrationScheduleSettings? RegistrationSchedule { get; set; }

    /// <summary>Cores ativas do grupo para o sorteio; nulo/vazio cai no trio padrão.</summary>
    public List<string>? ActiveTeamColors { get; set; }

    public IReadOnlyList<string> GetActiveTeamColors()
    {
        if (ActiveTeamColors is null)
            return ThreeColorDraw.DefaultActiveColors;
        try
        {
            ThreeColorDraw.ValidateActiveColors(ActiveTeamColors);
            return ActiveTeamColors;
        }
        catch (DomainException)
        {
            return ThreeColorDraw.DefaultActiveColors;
        }
    }

    /// <summary>cancellation-fine: multa por saída depois do horário-limite do dia do jogo (inativa por padrão).</summary>
    public CancellationFineSettings CancellationFine { get; set; } = new();

    public string ToJson() => JsonSerializer.Serialize(this);

    public static GroupSettings Parse(string? json)
    {
        if (string.IsNullOrWhiteSpace(json) || json == "{}")
            return new GroupSettings();
        try
        {
            return JsonSerializer.Deserialize<GroupSettings>(json, new JsonSerializerOptions
            {
                PropertyNameCaseInsensitive = true
            }) ?? new GroupSettings();
        }
        catch
        {
            return new GroupSettings();
        }
    }
}

/// <summary>Regras de inscrição preservadas entre a abertura, o sorteio e o início da partida.</summary>
public static class RegistrationPolicy
{
    public static void EnsureCanRegister(MatchStatus status)
    {
        if (status != MatchStatus.RegistrationOpen)
            throw new DomainException("Inscrições não estão abertas para esta partida.");
    }

    /// <summary>
    /// Política de preservação do elenco: até o sorteio (Drawn) a lista pode mudar e o sorteio é revalidado.
    /// Depois que a partida começa (InProgress/AwaitingClose) o elenco fica congelado: ninguém sai nem é removido;
    /// quem faltar é marcado como ausente no fechamento (presença).
    /// </summary>
    public static void EnsureCanWithdraw(MatchStatus status)
    {
        if (status is MatchStatus.Completed or MatchStatus.Cancelled)
            throw new DomainException("Não é possível sair desta partida.");
        if (IsLineupFrozen(status))
            throw new DomainException("A partida já começou: o elenco está preservado. Ausências são registradas na presença do fechamento.");
    }

    /// <summary>Partida iniciada ou aguardando fechamento: elenco sorteado não muda mais.</summary>
    public static bool IsLineupFrozen(MatchStatus status)
        => status is MatchStatus.InProgress or MatchStatus.AwaitingClose;
}

/// <summary>A posição persistida governa a ordem da fila.</summary>
public static class WaitlistLogic
{
    public static (RegistrationStatus Status, int? WaitlistPosition) Place(int confirmedCount, int playerLimit, int currentWaitlistCount)
    {
        if (confirmedCount < playerLimit)
            return (RegistrationStatus.Confirmed, null);
        return (RegistrationStatus.Waitlisted, currentWaitlistCount + 1);
    }

    /// <summary>
    /// A categoria de inscrição não altera a ordem publicada.
    /// A posição exibida é a mesma ordem usada na promoção.
    /// </summary>
    public static IEnumerable<MatchRegistration> QueueOrder(IEnumerable<MatchRegistration> registrations)
        => QueueOrder(registrations, slot: null);

    public static IEnumerable<MatchRegistration> QueueOrder(IEnumerable<MatchRegistration> registrations, TeamRole? slot)
        => registrations
            .Where(r => r.Status == RegistrationStatus.Waitlisted && (slot is null || r.Slot == slot.Value))
            .OrderBy(r => r.WaitlistPosition ?? int.MaxValue)
            .ThenBy(r => r.UpdatedAt)
            .ThenBy(r => r.CreatedAt)
            .ThenBy(r => r.Id);

    /// <summary>
    /// Promove da fila enquanto houver vaga e renumera a fila de 1 a N, sem lacunas.
    /// Sem slot (assinatura legada) opera sobre todas as inscrições da partida; com slot,
    /// confirmações, vagas e numeração da fila ficam isoladas naquele slot (linha ou goleiro).
    /// Opera só em memória. Retorna os promovidos.
    /// </summary>
    public static IReadOnlyList<MatchRegistration> Rebalance(IList<MatchRegistration> registrations, int playerLimit, DateTimeOffset now)
        => Rebalance(registrations, playerLimit, now, slot: null);

    public static IReadOnlyList<MatchRegistration> Rebalance(IList<MatchRegistration> registrations, int playerLimit, DateTimeOffset now, TeamRole? slot)
    {
        var promoted = new List<MatchRegistration>();
        var scoped = slot is null
            ? registrations.ToList()
            : registrations.Where(r => r.Slot == slot.Value).ToList();
        var confirmed = scoped.Count(r => r.Status == RegistrationStatus.Confirmed);
        foreach (var next in QueueOrder(scoped, slot).ToList())
        {
            if (confirmed >= playerLimit) break;
            Confirm(next, now);
            confirmed++;
            promoted.Add(next);
        }

        Renumber(QueueOrder(scoped, slot), now);

        foreach (var inactive in scoped.Where(r => r.Status != RegistrationStatus.Waitlisted && r.WaitlistPosition is not null))
            inactive.WaitlistPosition = null;

        return promoted;
    }

    public static void Confirm(MatchRegistration registration, DateTimeOffset now)
    {
        registration.Status = RegistrationStatus.Confirmed;
        registration.WaitlistPosition = null;
        registration.ConfirmedAt = now;
        registration.UpdatedAt = now;
    }

    public static void SetPosition(
        IReadOnlyList<MatchRegistration> registrations, MatchRegistration registration, int? position, DateTimeOffset now)
    {
        var queue = QueueOrder(registrations, registration.Slot).Where(r => r != registration).ToList();
        var target = position ?? queue.Count + 1;
        if (target < 1 || target > queue.Count + 1)
            throw new DomainException("Posição da fila inválida.");

        if (registration.Status != RegistrationStatus.Waitlisted)
            registration.WaitlistedAt = now;
        registration.Status = RegistrationStatus.Waitlisted;
        registration.ConfirmedAt = null;
        registration.UpdatedAt = now;
        queue.Insert(target - 1, registration);
        Renumber(queue, now);
    }

    public static void Renumber(IEnumerable<MatchRegistration> queue, DateTimeOffset now)
    {
        var position = 1;
        foreach (var waiting in queue)
        {
            if (waiting.WaitlistPosition != position)
            {
                waiting.WaitlistPosition = position;
                waiting.UpdatedAt = now;
            }
            position++;
        }
    }
}

public static class MatchTransitions
{
    private static readonly Dictionary<MatchStatus, HashSet<MatchStatus>> Allowed = new()
    {
        [MatchStatus.Draft] = [MatchStatus.RegistrationOpen, MatchStatus.Cancelled],
        [MatchStatus.RegistrationOpen] = [MatchStatus.RegistrationClosed, MatchStatus.Cancelled],
        [MatchStatus.RegistrationClosed] = [MatchStatus.Drawn, MatchStatus.RegistrationOpen, MatchStatus.Completed, MatchStatus.Cancelled],
        [MatchStatus.Drawn] = [MatchStatus.InProgress, MatchStatus.RegistrationClosed, MatchStatus.Completed, MatchStatus.Cancelled],
        [MatchStatus.InProgress] = [MatchStatus.AwaitingClose, MatchStatus.Completed, MatchStatus.Cancelled],
        [MatchStatus.AwaitingClose] = [MatchStatus.Completed],
        [MatchStatus.Completed] = [],
        [MatchStatus.Cancelled] = []
    };

    public static void EnsureTransition(MatchStatus from, MatchStatus to)
    {
        if (!Allowed.TryGetValue(from, out var set) || !set.Contains(to))
            throw new DomainException($"Transição de {from} para {to} não é permitida.");
    }

    public static bool CanClose(MatchStatus status)
        => status is MatchStatus.RegistrationClosed or MatchStatus.Drawn or MatchStatus.InProgress or MatchStatus.AwaitingClose;
}
