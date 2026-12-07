using System.Net.Http;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using FutebolAtemporal.Application.Matches;
using FutebolAtemporal.Domain.Services;
using FutebolAtemporal.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;

namespace FutebolAtemporal.Infrastructure.Services;

/// <summary>
/// deploy-custo-zero 2.3: configuração pública do job único do Cloud Scheduler. A credencial não fica aqui:
/// vem da identidade padrão da API (metadados da service account de execução).
/// </summary>
public sealed class SchedulerOptions
{
    public const string DefaultBaseUrl = "https://cloudscheduler.googleapis.com";

    public string? ProjectId { get; init; }
    public string? Location { get; init; }
    public string? JobName { get; init; }
    public string BaseUrl { get; init; } = DefaultBaseUrl;

    public bool IsConfigured
        => !string.IsNullOrWhiteSpace(ProjectId)
           && !string.IsNullOrWhiteSpace(Location)
           && !string.IsNullOrWhiteSpace(JobName);

    public string JobUrl
    {
        get
        {
            var baseUrl = BaseUrl.TrimEnd('/');
            return $"{baseUrl}/v1/projects/{ProjectId}/locations/{Location}/jobs/{JobName}";
        }
    }

    public static SchedulerOptions FromConfiguration(IConfiguration configuration)
    {
        var section = configuration.GetSection("RegistrationSchedule:Scheduler");
        var baseUrl = section["BaseUrl"];
        return new SchedulerOptions
        {
            ProjectId = section["ProjectId"],
            Location = section["Location"],
            JobName = section["JobName"],
            BaseUrl = string.IsNullOrWhiteSpace(baseUrl) ? DefaultBaseUrl : baseUrl.Trim(),
        };
    }
}

/// <summary>
/// Credencial da identidade padrão da API. No Cloud Run a service account de execução expõe um token de
/// curta duração pelo servidor de metadados; o provedor é um seam substituível no DI e não lê segredos.
/// </summary>
public interface ISchedulerAccessTokenProvider
{
    Task<string> GetAccessTokenAsync(CancellationToken ct = default);
}

public sealed class MetadataSchedulerAccessTokenProvider(IHttpClientFactory clients) : ISchedulerAccessTokenProvider
{
    private const string MetadataTokenUrl =
        "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token";

    private readonly SemaphoreSlim _gate = new(1, 1);
    private string? _token;
    private DateTimeOffset _expiresAt;

    public async Task<string> GetAccessTokenAsync(CancellationToken ct = default)
    {
        if (IsValid()) return _token!;

        await _gate.WaitAsync(ct);
        try
        {
            if (IsValid()) return _token!;

            using var request = new HttpRequestMessage(HttpMethod.Get, MetadataTokenUrl);
            request.Headers.TryAddWithoutValidation("Metadata-Flavor", "Google");
            var client = clients.CreateClient(CloudSchedulerJobClient.HttpClientName);
            using var response = await client.SendAsync(request, ct);
            if (!response.IsSuccessStatusCode)
                throw new SchedulerUnavailableException(
                    $"Os metadados da identidade padrão responderam {(int)response.StatusCode}.");

            using var document = await ReadJsonAsync(response, ct);
            var root = document.RootElement;
            var token = root.TryGetProperty("access_token", out var tokenProperty)
                        && tokenProperty.ValueKind == JsonValueKind.String
                ? tokenProperty.GetString()
                : null;
            if (string.IsNullOrWhiteSpace(token))
                throw new SchedulerUnavailableException(
                    "Os metadados da identidade padrão não retornaram access_token.");

            var expiresIn = root.TryGetProperty("expires_in", out var expiresProperty)
                            && expiresProperty.TryGetInt32(out var seconds)
                ? seconds
                : 300;
            _token = token;
            _expiresAt = DateTimeOffset.UtcNow.AddSeconds(Math.Max(30, expiresIn - 60));
            return token;
        }
        finally
        {
            _gate.Release();
        }
    }

    private bool IsValid() => _token is not null && DateTimeOffset.UtcNow < _expiresAt;

    private static async Task<JsonDocument> ReadJsonAsync(HttpResponseMessage response, CancellationToken ct)
    {
        try
        {
            return await JsonDocument.ParseAsync(
                await response.Content.ReadAsStreamAsync(ct), cancellationToken: ct);
        }
        catch (JsonException ex)
        {
            throw new SchedulerUnavailableException(
                "Os metadados da identidade padrão retornaram JSON inválido.", ex);
        }
    }
}

/// <summary>O retorno consumido do job é limitado ao nome, estado e cron (nunca a configuração completa).</summary>
public sealed record SchedulerJobState(string? Name, string? State, string? Schedule);

/// <summary>Falha recuperável de confirmação externa: a agenda salva permanece e a sincronização é repetida.</summary>
public sealed class SchedulerUnavailableException(string message, Exception? inner = null)
    : Exception(message, inner);

/// <summary>
/// Cliente mínimo da API REST do Cloud Scheduler. A atualização usa PATCH com updateMask=schedule e corpo
/// apenas com o cron; fuso, URI, cabeçalho do gatilho, prazo e política de retentativa do job são preservados.
/// </summary>
public sealed class CloudSchedulerJobClient(
    IHttpClientFactory clients,
    ISchedulerAccessTokenProvider tokens,
    SchedulerOptions options)
{
    public const string HttpClientName = "CloudScheduler";

    public static bool IsEnabled(string? state)
        => string.Equals(state, "ENABLED", StringComparison.OrdinalIgnoreCase);

    public static bool IsPaused(string? state)
        => string.Equals(state, "PAUSED", StringComparison.OrdinalIgnoreCase);

    public async Task<SchedulerJobState> GetAsync(CancellationToken ct)
    {
        using var response = await SendAsync(
            HttpMethod.Get, $"{options.JobUrl}?fields=name,state,schedule", json: null, ct: ct);
        try
        {
            using var document = await JsonDocument.ParseAsync(
                await response.Content.ReadAsStreamAsync(ct), cancellationToken: ct);
            var root = document.RootElement;
            return new SchedulerJobState(
                ReadString(root, "name"), ReadString(root, "state"), ReadString(root, "schedule"));
        }
        catch (JsonException ex)
        {
            throw new SchedulerUnavailableException("O Cloud Scheduler retornou JSON inválido.", ex);
        }
    }

    public async Task UpdateScheduleAsync(string cron, CancellationToken ct)
    {
        var body = JsonSerializer.Serialize(new { schedule = cron });
        using var response = await SendAsync(
            HttpMethod.Patch,
            $"{options.JobUrl}?updateMask=schedule&fields=name,state,schedule",
            body,
            ct);
    }

    public async Task PauseAsync(CancellationToken ct)
    {
        using var response = await SendAsync(
            HttpMethod.Post, $"{options.JobUrl}:pause?fields=name,state,schedule", json: null, ct: ct);
    }

    public async Task ResumeAsync(CancellationToken ct)
    {
        using var response = await SendAsync(
            HttpMethod.Post, $"{options.JobUrl}:resume?fields=name,state,schedule", json: null, ct: ct);
    }

    private async Task<HttpResponseMessage> SendAsync(
        HttpMethod method, string url, string? json, CancellationToken ct)
    {
        try
        {
            var token = await tokens.GetAccessTokenAsync(ct);
            using var request = new HttpRequestMessage(method, url);
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
            if (json is not null)
                request.Content = new StringContent(json, Encoding.UTF8, "application/json");

            var client = clients.CreateClient(HttpClientName);
            // Buffer pequeno: o retorno do job é limitado a três campos e o corpo precisa ser lido dentro
            // do prazo curto do cliente, junto com o tratamento de falha recuperável.
            var response = await client.SendAsync(request, ct);
            if (response.IsSuccessStatusCode) return response;

            var status = (int)response.StatusCode;
            response.Dispose();
            throw new SchedulerUnavailableException($"O Cloud Scheduler respondeu {status}.");
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            throw new SchedulerUnavailableException("Tempo esgotado ao chamar o Cloud Scheduler.");
        }
        catch (HttpRequestException ex)
        {
            throw new SchedulerUnavailableException("Falha de rede ao chamar o Cloud Scheduler.", ex);
        }
    }

    private static string? ReadString(JsonElement root, string name)
        => root.ValueKind == JsonValueKind.Object
           && root.TryGetProperty(name, out var property)
           && property.ValueKind == JsonValueKind.String
            ? property.GetString()
            : null;
}

/// <summary>Resultado da reconciliação: pendente expõe o código estável sem detalhes do provedor.</summary>
public sealed record SchedulerSyncResult(bool Pending, string? Code)
{
    public static readonly SchedulerSyncResult Synced = new(false, null);
    public static readonly SchedulerSyncResult PendingSync = new(true, SchedulerSyncDto.SyncFailedCode);
}

public interface IRegistrationScheduleSchedulerSynchronizer
{
    /// <summary>
    /// Reconcilia o job único a partir da agenda já persistida e confirmada. A gravação da agenda não
    /// participa desta transação: no PostgreSQL a serialização usa uma transação própria com
    /// <c>pg_advisory_xact_lock</c> e a projeção AsNoTracking relê o estado confirmado depois da trava;
    /// nos demais bancos um portão local do processo faz o mesmo papel. Não abre transação nem varre
    /// grupos quando o Scheduler não está configurado.
    /// </summary>
    Task<SchedulerSyncResult> ReconcileAsync(CancellationToken ct = default);

    /// <summary>Lê a pendência persistida (qualquer grupo) para o contrato da agenda.</summary>
    Task<SchedulerSyncDto> ReadStatusAsync(CancellationToken ct = default);
}

/// <summary>
/// deploy-custo-zero 2.3: mantém o job único do Cloud Scheduler alinhado à próxima janela efetiva. A agenda
/// salva é confirmada antes da chamada externa; a reconciliação é uma transação separada, então uma falha
/// ou rollback dela não desfaz a agenda. A pendência fica registrada nas configurações do grupo e a
/// repetição do salvamento ou de uma chamada agendada reaplica o estado confirmado de forma idempotente.
/// </summary>
public sealed class RegistrationScheduleSchedulerSynchronizer(
    AppDbContext db,
    IRegistrationScheduleProjection projection,
    CloudSchedulerJobClient client,
    SchedulerOptions options,
    ILogger<RegistrationScheduleSchedulerSynchronizer> logger)
    : IRegistrationScheduleSchedulerSynchronizer
{
    /// <summary>Trava de transação por instalação; hashtext mantém a chave estável e limitada a um int4.</summary>
    public const string AdvisoryLockSql =
        "SELECT pg_advisory_xact_lock(hashtext('futebol-atemporal:registration-schedule'))";

    /// <summary>
    /// Fallback apenas para provedores sem trava de transação compartilhável (SQLite/dev). No PostgreSQL
    /// a serialização entre processos é exclusivamente a trava de transação, para não mascarar o pooler.
    /// </summary>
    private static readonly SemaphoreSlim LocalGate = new(1, 1);

    public async Task<SchedulerSyncResult> ReconcileAsync(CancellationToken ct = default)
    {
        // Caminho local sem Scheduler: nenhuma transação nem varredura de grupos.
        if (!options.IsConfigured) return SchedulerSyncResult.Synced;

        if (db.Database.IsNpgsql())
            return await ReconcileInTransactionAsync(ct);

        await LocalGate.WaitAsync(ct);
        try
        {
            return await ReconcileInTransactionAsync(ct);
        }
        finally
        {
            LocalGate.Release();
        }
    }

    public async Task<SchedulerSyncDto> ReadStatusAsync(CancellationToken ct = default)
    {
        // Em dev/sem Scheduler a pendência não é coletada nem varrida.
        if (!options.IsConfigured) return new SchedulerSyncDto(false, null);

        var settings = await db.FootballGroups.AsNoTracking()
            .Select(group => group.SettingsJson)
            .ToListAsync(ct);

        foreach (var json in settings)
        {
            if (GroupSettings.Parse(json).SchedulerSync?.Pending == true)
                return new SchedulerSyncDto(true, SchedulerSyncDto.SyncFailedCode);
        }

        return new SchedulerSyncDto(false, null);
    }

    private async Task<SchedulerSyncResult> ReconcileInTransactionAsync(CancellationToken ct)
    {
        // Transação separada da gravação da agenda: um rollback daqui nunca desfaz o cron já aplicado.
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        if (db.Database.IsNpgsql())
            await db.Database.ExecuteSqlRawAsync(AdvisoryLockSql, ct);

        var sync = await ReconcileCoreAsync(ct);
        await transaction.CommitAsync(ct);
        return sync;
    }

    private async Task<SchedulerSyncResult> ReconcileCoreAsync(CancellationToken ct)
    {
        try
        {
            var target = await projection.NextAsync(ct);
            var job = await client.GetAsync(ct);
            if (target is null)
            {
                if (CloudSchedulerJobClient.IsEnabled(job.State))
                    await client.PauseAsync(ct);
                else if (!CloudSchedulerJobClient.IsPaused(job.State))
                    throw new SchedulerUnavailableException(
                        $"O job do Scheduler está em {DescribeState(job.State)}; é preciso recuperá-lo antes de pausar ou retomar.");
            }
            else
            {
                if (CloudSchedulerJobClient.IsPaused(job.State) || CloudSchedulerJobClient.IsEnabled(job.State))
                {
                    if (!string.Equals(job.Schedule, target.Cron, StringComparison.Ordinal))
                        await client.UpdateScheduleAsync(target.Cron, ct);
                    if (CloudSchedulerJobClient.IsPaused(job.State))
                        await client.ResumeAsync(ct);
                }
                else
                {
                    // UPDATE_FAILED/DISABLED exigem o procedimento documentado do operador; não mascara
                    // a condição tentando atualizar um job que o provedor não consegue confirmar.
                    throw new SchedulerUnavailableException(
                        $"O job do Scheduler está em {DescribeState(job.State)}; é preciso recuperá-lo antes de atualizar o cron.");
                }
            }

            await ClearPendingAsync(ct);
            return SchedulerSyncResult.Synced;
        }
        catch (SchedulerUnavailableException ex)
        {
            logger.LogWarning(
                "Reconciliação do job do Scheduler ficou pendente: {Reason}", ex.Message);
            await MarkPendingAsync(ct);
            return SchedulerSyncResult.PendingSync;
        }
        catch (Exception ex) when (ex is HttpRequestException or IOException or JsonException)
        {
            logger.LogWarning(
                "Reconciliação do job do Scheduler ficou pendente: {Reason}", ex.Message);
            await MarkPendingAsync(ct);
            return SchedulerSyncResult.PendingSync;
        }
    }

    private static string DescribeState(string? state)
        => string.IsNullOrWhiteSpace(state) ? "estado desconhecido" : state;

    private async Task MarkPendingAsync(CancellationToken ct)
    {
        var groups = await db.FootballGroups.ToListAsync(ct);
        foreach (var group in groups)
        {
            var settings = GroupSettings.Parse(group.SettingsJson);
            settings.SchedulerSync = new SchedulerSyncSettings
            {
                Pending = true,
                Code = SchedulerSyncDto.SyncFailedCode,
            };
            group.SettingsJson = settings.ToJson();
        }

        if (groups.Count > 0) await db.SaveChangesAsync(ct);
    }

    private async Task ClearPendingAsync(CancellationToken ct)
    {
        var groups = await db.FootballGroups.ToListAsync(ct);
        var changed = false;
        foreach (var group in groups)
        {
            var settings = GroupSettings.Parse(group.SettingsJson);
            if (settings.SchedulerSync is null) continue;

            settings.SchedulerSync = null;
            group.SettingsJson = settings.ToJson();
            changed = true;
        }

        if (changed) await db.SaveChangesAsync(ct);
    }
}
