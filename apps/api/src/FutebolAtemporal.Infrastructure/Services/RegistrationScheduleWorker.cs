using FutebolAtemporal.Application.Matches;
using FutebolAtemporal.Domain.Services;
using FutebolAtemporal.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace FutebolAtemporal.Infrastructure.Services;

/// <summary>
/// registration-openings: a cada minuto materializa a próxima partida dos grupos com agenda ativa e envia os avisos
/// de janelas que abriram. No Cloud Run escalado a zero o ciclo pode atrasar; a leitura de `matches/upcoming`
/// também materializa, e o aviso sai na próxima instância ativa. Desligue com RegistrationSchedule:WorkerEnabled=false.
/// </summary>
public sealed class RegistrationScheduleWorker(IServiceScopeFactory scopes, IConfiguration configuration, ILogger<RegistrationScheduleWorker> logger)
    : BackgroundService
{
    private static readonly TimeSpan Interval = TimeSpan.FromMinutes(1);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!configuration.GetValue("RegistrationSchedule:WorkerEnabled", true)) return;
        using var timer = new PeriodicTimer(Interval);
        do
        {
            try
            {
                await RunOnceAsync(stoppingToken);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                logger.LogWarning(ex, "Ciclo da agenda de aberturas falhou; tenta de novo no próximo minuto.");
            }
        } while (await timer.WaitForNextTickAsync(stoppingToken));
    }

    private async Task RunOnceAsync(CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var service = scope.ServiceProvider.GetRequiredService<IRegistrationScheduleService>();
        var groups = await db.FootballGroups.AsNoTracking().Select(g => new { g.Id, g.SettingsJson }).ToListAsync(ct);
        foreach (var g in groups.Where(g => GroupSettings.Parse(g.SettingsJson).RegistrationSchedule is { Enabled: true }))
            await service.EnsureNextMatchAsync(g.Id, ct);
        await service.NotifyDueOpeningsAsync(ct);
    }
}
