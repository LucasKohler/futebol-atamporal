using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace FutebolAtemporal.Infrastructure.Services;

/// <summary>
/// registration-openings: a cada minuto executa o <see cref="RegistrationScheduleCycle"/> nos ambientes em que o
/// worker local fica habilitado. No Cloud Run ele roda desligado (RegistrationSchedule:WorkerEnabled=false) e o
/// ciclo chega dentro da requisição pelo POST do Scheduler; a leitura de `matches/upcoming` continua
/// materializando a partida seguinte.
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
                await using var scope = scopes.CreateAsyncScope();
                await scope.ServiceProvider.GetRequiredService<RegistrationScheduleCycle>().RunOnceAsync(stoppingToken);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                logger.LogWarning(ex, "Ciclo da agenda de aberturas falhou; tenta de novo no próximo minuto.");
            }
        } while (await timer.WaitForNextTickAsync(stoppingToken));
    }
}
