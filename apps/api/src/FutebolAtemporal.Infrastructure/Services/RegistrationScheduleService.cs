using FutebolAtemporal.Application.Matches;
using FutebolAtemporal.Application.Notifications;
using FutebolAtemporal.Domain.Entities;
using FutebolAtemporal.Domain.Enums;
using FutebolAtemporal.Domain.Exceptions;
using FutebolAtemporal.Domain.Services;
using FutebolAtemporal.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace FutebolAtemporal.Infrastructure.Services;

/// <summary>
/// registration-openings: agenda semanal guardada em <see cref="GroupSettings.RegistrationSchedule"/>.
/// A próxima partida é materializada de forma idempotente (índice único grupo + data local) e o aviso de cada janela
/// sai uma vez só (marcadores na partida + dedupe da notificação).
/// </summary>
public sealed class RegistrationScheduleService(
    AppDbContext db,
    TimeProvider clock,
    IServiceProvider services,
    INotificationTriggerService notifications,
    IRegistrationScheduleSchedulerSynchronizer schedulerSync,
    ILogger<RegistrationScheduleService> logger) : IRegistrationScheduleService
{
    private const string MonthlyWindow = "monthly";
    private const string CasualWindow = "casual";
    private const int MaxOccurrencesAhead = 260;

    /// <summary>Prazo próprio da reconciliação depois do commit: não depende do cancelamento do cliente.</summary>
    private static readonly TimeSpan ReconcileAfterCommitTimeout = TimeSpan.FromSeconds(30);

    /// <summary>Código estável para a retentativa recuperável da gravação de avisos.</summary>
    public const string RegistrationOpeningsPendingCode = "registration_openings_pending";

    public async Task<RegistrationScheduleDto> GetAsync(Guid userId, Guid groupId, CancellationToken ct = default)
    {
        await AccessHelper.RequireMemberAsync(db, userId, groupId, ct);
        var group = await db.FootballGroups.AsNoTracking().FirstAsync(g => g.Id == groupId, ct);
        var sync = await schedulerSync.ReadStatusAsync(ct);
        return ToDto(group, GroupSettings.Parse(group.SettingsJson), sync);
    }

    public async Task<RegistrationScheduleDto> UpdateAsync(Guid userId, Guid groupId, UpdateRegistrationScheduleRequest request, CancellationToken ct = default)
    {
        await AccessHelper.RequireMemberAsync(db, userId, groupId, ct, adminOnly: true);
        var schedule = new RegistrationScheduleSettings
        {
            Enabled = request.Enabled,
            MatchDay = ToDay(request.MatchDay),
            MatchTime = request.MatchTime?.Trim() ?? string.Empty,
            Location = request.Location?.Trim() ?? string.Empty,
            Title = string.IsNullOrWhiteSpace(request.Title) ? null : request.Title.Trim(),
            PlayerLimit = request.PlayerLimit,
            MonthlyOpenDay = ToDay(request.MonthlyOpenDay),
            MonthlyOpenTime = request.MonthlyOpenTime?.Trim() ?? string.Empty,
            CasualOpenDay = ToDay(request.CasualOpenDay),
            CasualOpenTime = request.CasualOpenTime?.Trim() ?? string.Empty,
        };
        RegistrationSchedulePolicy.Validate(schedule);

        var group = await db.FootballGroups.FirstAsync(g => g.Id == groupId, ct);
        var settings = GroupSettings.Parse(group.SettingsJson);
        var fine = new CancellationFineSettings
        {
            Enabled = request.CancellationFineEnabled,
            DeadlineTime = request.CancellationFineDeadline?.Trim() ?? settings.CancellationFine.DeadlineTime,
            Amount = request.CancellationFineAmount ?? settings.CancellationFine.Amount,
        };
        CancellationFinePolicy.Validate(fine);
        settings.RegistrationSchedule = schedule;
        settings.AutoPromoteWaitlist = request.AutoPromoteWaitlist;
        settings.CancellationFine = fine;
        group.SettingsJson = settings.ToJson();

        // A agenda é confirmada antes de qualquer chamada externa. A reconciliação seguinte usa uma
        // transação separada; um rollback dela não pode desfazer o cron aplicado nem a agenda salva.
        await db.SaveChangesAsync(ct);

        // A projeção e a pendência devem reler o estado confirmado, não o cache do escopo: uma edição
        // concorrente pode ter gravado uma agenda mais nova enquanto esta chamada ainda estava aberta.
        db.ChangeTracker.Clear();

        // Depois do commit a reconciliação tem prazo próprio e não participa da transação da edição: um
        // cancelamento do cliente no meio da rede não pode apagar o sinal de recuperação (a pendência é
        // registrada antes do I/O pelo sincronizador). Esgotado o prazo, o contrato reporta pendência.
        SchedulerSyncResult sync;
        using (var deadline = new CancellationTokenSource(ReconcileAfterCommitTimeout))
        {
            try
            {
                sync = await schedulerSync.ReconcileAsync(deadline.Token);
            }
            catch (OperationCanceledException)
            {
                logger.LogWarning(
                    "Reconciliação do Scheduler excedeu {Timeout}s depois da agenda confirmada; fica pendente.",
                    ReconcileAfterCommitTimeout.TotalSeconds);
                sync = SchedulerSyncResult.PendingSync;
            }
        }

        return ToDto(group, settings, new SchedulerSyncDto(sync.Pending, sync.Code));
    }

    public async Task<Guid?> EnsureNextMatchAsync(Guid groupId, CancellationToken ct = default)
    {
        var group = await db.FootballGroups.AsNoTracking().FirstOrDefaultAsync(g => g.Id == groupId, ct);
        if (group is null) return null;
        var settings = GroupSettings.Parse(group.SettingsJson);
        var schedule = settings.RegistrationSchedule;
        if (schedule is not { Enabled: true }) return null;

        // Agenda antiga/inválida (ex.: "9:00" em vez de "09:00") não derruba o ciclo: ela deixa de
        // materializar ocorrência nova, e as partidas já persistidas continuam recebendo os avisos.
        try
        {
            RegistrationSchedulePolicy.Validate(schedule);
        }
        catch (DomainException ex)
        {
            logger.LogWarning(
                "Agenda do grupo {GroupId} inválida para materializar a próxima partida ({Code}).",
                groupId, ex.Code);
            return null;
        }

        // Já existe partida em andamento ou futura: nada a fazer.
        var hasOpen = await db.Matches.AsNoTracking().AnyAsync(m => m.GroupId == groupId
            && m.Status != MatchStatus.Completed && m.Status != MatchStatus.Cancelled, ct);
        if (hasOpen) return null;

        // A ocorrência já persistida só libera a semana seguinte quando encerrou (concluída ou cancelada).
        // Uma ocorrência ainda ativa — inclusive a que outra requisição materializou entre a checagem de
        // hasOpen e esta busca — encerra a busca aqui: avançar criaria uma segunda partida ativa para o
        // mesmo grupo, quebrando a unicidade garantida pelo índice (GroupId, ScheduleLocalDate).
        var timeZone = TimeZoneOf(group);
        var cursor = clock.GetUtcNow();
        ScheduleOccurrence? occurrence = null;
        for (var attempt = 0; attempt < MaxOccurrencesAhead; attempt++)
        {
            var candidate = RegistrationSchedulePolicy.Next(schedule, timeZone, cursor);
            var existing = await db.Matches.AsNoTracking()
                .Where(m => m.GroupId == groupId && m.ScheduleLocalDate == candidate.LocalDate)
                .Select(m => new { m.Status })
                .FirstOrDefaultAsync(ct);
            if (existing is null)
            {
                occurrence = candidate;
                break;
            }

            if (existing.Status is not (MatchStatus.Completed or MatchStatus.Cancelled))
                return null;

            cursor = candidate.StartsAt;
        }
        if (occurrence is null) return null;

        var match = new Match
        {
            Id = Guid.NewGuid(),
            GroupId = groupId,
            Title = schedule.Title,
            StartsAt = occurrence.StartsAt,
            Location = schedule.Location,
            PlayerLimit = schedule.PlayerLimit,
            GoalkeeperLimit = settings.DefaultGoalkeeperLimit,
            Status = MatchStatus.RegistrationOpen,
            MonthlyRegistrationOpensAt = occurrence.MonthlyOpensAt,
            CasualRegistrationOpensAt = occurrence.CasualOpensAt,
            ScheduleLocalDate = occurrence.LocalDate,
        };
        db.Matches.Add(match);
        try
        {
            await db.SaveChangesAsync(ct);
            return match.Id;
        }
        catch (DbUpdateException)
        {
            db.Entry(match).State = EntityState.Detached;
            // Outra requisição criou a mesma ocorrência ao mesmo tempo: o índice único segurou.
            if (await db.Matches.AsNoTracking().AnyAsync(m => m.GroupId == groupId && m.ScheduleLocalDate == occurrence.LocalDate, ct))
                return null;
            throw;
        }
    }

    public async Task<int> NotifyDueOpeningsAsync(CancellationToken ct = default)
    {
        var now = clock.GetUtcNow();
        var dueIds = await db.Matches.AsNoTracking()
            .Where(m => m.ScheduleLocalDate != null && m.Status == MatchStatus.RegistrationOpen
                && ((m.MonthlyOpenNotifiedAt == null && m.MonthlyRegistrationOpensAt != null)
                    || (m.CasualOpenNotifiedAt == null && m.CasualRegistrationOpensAt != null)))
            .Select(m => m.Id)
            .ToListAsync(ct);

        var sent = 0;
        List<Exception>? failures = null;
        foreach (var matchId in dueIds)
        {
            // Uma partida com problema não interrompe as outras: cada aviso/marcador tem seu SaveChanges,
            // então o que já foi persistido permanece e a retentativa cuida só do que faltou.
            try
            {
                sent += await NotifyMatchAsync(matchId, now, ct);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                (failures ??= new List<Exception>()).Add(ex);
                logger.LogWarning(ex,
                    "Aviso da janela da partida {MatchId} ficou pendente; as demais seguem neste ciclo.",
                    matchId);
            }
        }

        if (sent > 0) notifications.SignalDispatcher();

        if (failures is not null)
            throw new ServiceUnavailableException(
                "A gravação de um aviso de abertura ficou pendente; a chamada pode ser repetida.",
                RegistrationOpeningsPendingCode);

        return sent;
    }

    /// <summary>
    /// Grava o aviso e o marcador da janela numa tentativa limitada. Se o <see cref="Match.Version"/> mudar
    /// entre a leitura e a gravação (ex.: admin ajustando a lista), o SaveChanges falha inteiro — nada é
    /// duplicado — e a releitura do estado confirmado permite repetir. Esgotadas as tentativas, a falha é
    /// explícita para o chamador e a janela continua sem marcador, pronta para a retentativa do Scheduler.
    /// </summary>
    private async Task<int> NotifyMatchAsync(Guid matchId, DateTimeOffset now, CancellationToken ct)
    {
        const int maxAttempts = 3;

        for (var attempt = 1; ; attempt++)
        {
            // A entidade rastreada é a fonte única da elegibilidade e dos carimbos: a versão que entra no
            // UPDATE do SaveChanges é exatamente a que foi lida aqui. Se outra requisição fechar/cancelar a
            // partida ou adiar a janela depois desta leitura, o token de concorrência falha e a repetição
            // relê o estado confirmado — nunca se enfileira aviso para partida fechada ou janela futura.
            var match = await db.Matches.FirstOrDefaultAsync(m => m.Id == matchId, ct);
            if (match is null || match.Status != MatchStatus.RegistrationOpen) return 0;

            var monthlyDue = match.MonthlyOpenNotifiedAt is null && match.MonthlyRegistrationOpensAt <= now;
            var casualDue = match.CasualOpenNotifiedAt is null && match.CasualRegistrationOpensAt <= now;
            if (!monthlyDue && !casualDue) return 0;

            // Audiência e elegibilidade relidas agora, na hora de avisar.
            var (monthlyUsers, casualUsers) = await AudienceAsync(match.GroupId, now, ct);
            if (monthlyDue)
            {
                await notifications.EnqueueScheduledMatchOpenAsync(match.GroupId, match.Id, monthlyUsers, MonthlyWindow, ct);
                match.MonthlyOpenNotifiedAt = now;
            }
            if (casualDue)
            {
                await notifications.EnqueueScheduledMatchOpenAsync(match.GroupId, match.Id, casualUsers, CasualWindow, ct);
                match.CasualOpenNotifiedAt = now;
            }

            try
            {
                // Aviso e marcador no mesmo SaveChanges: o índice único do aviso e o marcador da janela entram
                // juntos ou não entram. O aviso também não pode ser engolido: sem marcador a retentativa o grava.
                await db.SaveChangesAsync(ct);
                return (monthlyDue ? 1 : 0) + (casualDue ? 1 : 0);
            }
            catch (DbUpdateConcurrencyException ex) when (attempt < maxAttempts)
            {
                // Match.Version mudou durante a audiência/I-O: o aviso e o marcador desta tentativa não foram
                // gravados. Descarta o cache do escopo, relê o estado confirmado e repete sem duplicar.
                logger.LogInformation(ex,
                    "Aviso da janela da partida {MatchId} disputou a versão da partida; relendo e repetindo.",
                    match.Id);
                db.ChangeTracker.Clear();
            }
            catch (DbUpdateException ex)
            {
                // Reentrega concorrente ou esgotamento das tentativas: se outra execução já gravou o aviso e o
                // marcador, confirma o resultado persistido. Se a janela continua pendente, a falha é
                // recuperável e precisa chegar ao chamador (o ciclo rearma e o Scheduler repete).
                logger.LogInformation(ex, "Aviso de abertura da partida {MatchId} disputado por outra execução.", match.Id);
                db.ChangeTracker.Clear();
                var persisted = await db.Matches.AsNoTracking()
                    .Where(m => m.Id == match.Id)
                    .Select(m => new { m.MonthlyOpenNotifiedAt, m.CasualOpenNotifiedAt })
                    .FirstOrDefaultAsync(ct);
                if ((monthlyDue && persisted?.MonthlyOpenNotifiedAt is null)
                    || (casualDue && persisted?.CasualOpenNotifiedAt is null))
                    throw new InvalidOperationException(
                        "A janela da abertura continua pendente depois de um conflito de persistência; a retentativa precisa gravar o aviso.", ex);
                return 0;
            }
        }
    }

    public async Task<MatchDetailDto> OpenNowAsync(Guid userId, Guid matchId, OpenNowRequest request, CancellationToken ct = default)
    {
        var match = await db.Matches.AsNoTracking().FirstOrDefaultAsync(m => m.Id == matchId, ct)
            ?? throw new NotFoundException("Partida não encontrada.");
        await AccessHelper.RequireAdminForMatchAsync(db, userId, match, ct);

        var now = clock.GetUtcNow();
        // Mensalistas abrem antes dos avulsos (regra das janelas): se ainda não abriram, abrem um segundo antes.
        var monthly = match.MonthlyRegistrationOpensAt is { } m && m < now ? m : now.AddSeconds(-1);
        // Resolvido sob demanda: IRegistrationService -> IMatchService -> esta agenda (evita ciclo de DI).
        var registrations = services.GetRequiredService<IRegistrationService>();
        return await registrations.UpdateWindowsAsync(userId, matchId, new UpdateRegistrationWindowsRequest(
            monthly.ToString("O"), now.ToString("O"), request.ExpectedVersion ?? match.Version,
            string.IsNullOrWhiteSpace(request.Reason) ? "Abrir agora" : request.Reason), ct);
    }

    /// <summary>Usuários ativos do grupo separados entre mensalistas (janela 1) e os demais (janela 2).</summary>
    private async Task<(List<Guid> Monthly, List<Guid> Casual)> AudienceAsync(Guid groupId, DateTimeOffset now, CancellationToken ct)
    {
        var members = await db.GroupMemberships.AsNoTracking()
            .Where(gm => gm.GroupId == groupId && gm.Status == MembershipStatus.Active)
            .Join(db.PlayerProfiles.AsNoTracking(), gm => gm.UserId, p => p.UserId, (gm, p) => new { gm.UserId, ProfileId = p.Id })
            .ToListAsync(ct);
        var monthly = new List<Guid>();
        var casual = new List<Guid>();
        foreach (var m in members)
            (await RegistrationEligibility.IsMonthlyAsync(db, groupId, m.ProfileId, now, ct) ? monthly : casual).Add(m.UserId);
        return (monthly, casual);
    }

    private RegistrationScheduleDto ToDto(
        FootballGroup group, GroupSettings settings, SchedulerSyncDto? schedulerSync = null)
    {
        var s = settings.RegistrationSchedule ?? new RegistrationScheduleSettings { Location = string.Empty };
        ScheduleOccurrence? next = null;
        try
        {
            if (settings.RegistrationSchedule is not null)
            {
                RegistrationSchedulePolicy.Validate(s);
                next = RegistrationSchedulePolicy.Next(s, TimeZoneOf(group), clock.GetUtcNow());
            }
        }
        catch (DomainException)
        {
            next = null; // agenda antiga inválida: mostra os campos sem calcular a próxima
        }

        return new RegistrationScheduleDto(
            s.Enabled, (int)s.MatchDay, s.MatchTime, s.Location, s.Title, s.PlayerLimit,
            (int)s.MonthlyOpenDay, s.MonthlyOpenTime, (int)s.CasualOpenDay, s.CasualOpenTime,
            settings.AutoPromoteWaitlist, group.TimeZoneId,
            next?.StartsAt, next?.MonthlyOpensAt, next?.CasualOpensAt,
            settings.CancellationFine.Enabled, settings.CancellationFine.DeadlineTime, settings.CancellationFine.Amount,
            schedulerSync, settings.DefaultPlayerLimit, settings.DefaultGoalkeeperLimit);
    }

    private static TimeZoneInfo TimeZoneOf(FootballGroup group)
    {
        try { return TimeZoneInfo.FindSystemTimeZoneById(group.TimeZoneId); }
        catch (TimeZoneNotFoundException) { return TimeZoneInfo.Utc; }
    }

    private static DayOfWeek ToDay(int day)
        => day is >= 0 and <= 6 ? (DayOfWeek)day : throw new DomainException("Dia da semana inválido.", "invalid_schedule_day");
}
