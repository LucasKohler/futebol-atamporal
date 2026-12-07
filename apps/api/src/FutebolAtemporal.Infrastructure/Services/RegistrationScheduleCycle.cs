using FutebolAtemporal.Application.Matches;
using FutebolAtemporal.Domain.Exceptions;
using FutebolAtemporal.Domain.Services;
using FutebolAtemporal.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace FutebolAtemporal.Infrastructure.Services;

/// <summary>
/// registration-openings: ciclo completo da agenda em um escopo por execução. Materializa a próxima partida dos
/// grupos com agenda ativa e persiste os avisos das janelas que abriram. É o mesmo ciclo para o
/// <see cref="RegistrationScheduleWorker"/> (ambientes em que ele fica habilitado) e para o POST interno que o
/// Cloud Scheduler chama dentro da requisição. A falha de persistência sobe para o chamador: o marcador da janela
/// só é gravado junto do aviso, então a retentativa consegue gravar o aviso uma única vez.
///
/// Uma agenda legada inválida em um grupo não interrompe os demais nem os avisos já persistidos; e o rearme do
/// job acontece mesmo quando a gravação de um aviso ficou pendente, para que o próprio Scheduler repita o ciclo.
/// </summary>
public sealed class RegistrationScheduleCycle(
    AppDbContext db,
    IRegistrationScheduleService schedule,
    IRegistrationScheduleSchedulerSynchronizer schedulerSync,
    ILogger<RegistrationScheduleCycle> logger)
{
    /// <summary>Prazo do rearme depois das gravações: não depende do cancelamento da chamada do Scheduler.</summary>
    private static readonly TimeSpan RearmTimeout = TimeSpan.FromSeconds(30);

    public async Task RunOnceAsync(CancellationToken ct = default)
    {
        var groups = await db.FootballGroups.AsNoTracking()
            .Select(g => new { g.Id, g.SettingsJson })
            .ToListAsync(ct);

        var materialized = 0;
        foreach (var group in groups)
        {
            var active = GroupSettings.Parse(group.SettingsJson).RegistrationSchedule is { Enabled: true };
            if (!active) continue;

            // EnsureNextMatchAsync valida a agenda e devolve null para agenda legada inválida: o grupo
            // problemático deixa de materializar, sem derrubar a materialização e os avisos dos outros.
            try
            {
                if (await schedule.EnsureNextMatchAsync(group.Id, ct) is not null) materialized++;
            }
            catch (DomainException ex)
            {
                logger.LogWarning(
                    "Agenda do grupo {GroupId} inválida para materializar a próxima partida ({Code}).",
                    group.Id, ex.Code);
            }
        }

        var notified = 0;
        ServiceUnavailableException? notifyFailure = null;
        try
        {
            notified = await schedule.NotifyDueOpeningsAsync(ct);
        }
        catch (ServiceUnavailableException ex)
            when (ex.Code == RegistrationScheduleService.RegistrationOpeningsPendingCode)
        {
            // Cada aviso tem seu próprio SaveChanges: o que já foi gravado permanece. O rearme abaixo
            // transforma a janela sem marcador em disparo de recuperação, e a próxima execução grava uma vez.
            notifyFailure = ex;
            logger.LogWarning(ex,
                "Ciclo da agenda com aviso pendente; rearmando o job para a janela de recuperação.");
        }

        // O fim da execução agendada rearma o job para a próxima janela efetiva (ou o pausa). Se a
        // confirmação externa falhar, a pendência fica registrada e a chamada pode ser repetida: o ciclo
        // é idempotente, e o Scheduler deve receber falha recuperável para tentar de novo.
        SchedulerSyncResult sync;
        using (var deadline = new CancellationTokenSource(RearmTimeout))
        {
            try
            {
                sync = await schedulerSync.ReconcileAsync(deadline.Token);
            }
            catch (OperationCanceledException)
            {
                logger.LogWarning(
                    "Rearme do job excedeu {Timeout}s; fica pendente para a próxima execução.",
                    RearmTimeout.TotalSeconds);
                sync = SchedulerSyncResult.PendingSync;
            }
        }

        if (sync.Pending)
            throw new ServiceUnavailableException(
                "A sincronização do job do Scheduler ficou pendente; a chamada pode ser repetida.",
                SchedulerSyncDto.SyncFailedCode);

        if (notifyFailure is not null) throw notifyFailure;

        if (materialized > 0 || notified > 0)
            logger.LogInformation(
                "Ciclo da agenda de aberturas: {Matches} partida(s) materializada(s), {Windows} janela(s) avisada(s).",
                materialized, notified);
    }
}
