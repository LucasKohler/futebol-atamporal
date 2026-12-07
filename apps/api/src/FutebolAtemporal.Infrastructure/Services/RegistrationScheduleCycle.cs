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
/// </summary>
public sealed class RegistrationScheduleCycle(
    AppDbContext db,
    IRegistrationScheduleService schedule,
    IRegistrationScheduleSchedulerSynchronizer schedulerSync,
    ILogger<RegistrationScheduleCycle> logger)
{
    public async Task RunOnceAsync(CancellationToken ct = default)
    {
        var groups = await db.FootballGroups.AsNoTracking()
            .Select(g => new { g.Id, g.SettingsJson })
            .ToListAsync(ct);

        var materialized = 0;
        foreach (var group in groups.Where(g => GroupSettings.Parse(g.SettingsJson).RegistrationSchedule is { Enabled: true }))
        {
            if (await schedule.EnsureNextMatchAsync(group.Id, ct) is not null) materialized++;
        }

        var notified = await schedule.NotifyDueOpeningsAsync(ct);

        // O fim da execução agendada rearma o job para a próxima janela efetiva (ou o pausa). Se a
        // confirmação externa falhar, a pendência fica registrada e a chamada pode ser repetida: o ciclo
        // é idempotente, e o Scheduler deve receber falha recuperável para tentar de novo.
        var sync = await schedulerSync.ReconcileAsync(ct);
        if (sync.Pending)
            throw new ServiceUnavailableException(
                "A sincronização do job do Scheduler ficou pendente; a chamada pode ser repetida.",
                SchedulerSyncDto.SyncFailedCode);

        if (materialized > 0 || notified > 0)
            logger.LogInformation(
                "Ciclo da agenda de aberturas: {Matches} partida(s) materializada(s), {Windows} janela(s) avisada(s).",
                materialized, notified);
    }
}
