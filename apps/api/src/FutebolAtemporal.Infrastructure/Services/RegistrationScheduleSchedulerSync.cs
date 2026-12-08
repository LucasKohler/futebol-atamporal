using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using FutebolAtemporal.Application.Matches;
using FutebolAtemporal.Domain.Entities;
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

    /// <summary>
    /// Descarta a credencial em cache quando o provedor a recusou (401). Implementação padrão vazia:
    /// apenas o provedor de metadados mantém cache.
    /// </summary>
    void Invalidate(string? accessToken)
    {
    }
}

/// <summary>
/// Token do servidor de metadados com par token/expiração guardado numa única referência imutável: quem lê
/// sem a trava nunca combina o token de uma aquisição com a expiração de outra. A validade é sempre menor
/// que a anunciada por <c>expires_in</c> (margem de 60s ou metade da vida), porque usar um token vencido
/// só produz 401 e uma nova chamada de rede.
/// </summary>
public sealed class MetadataSchedulerAccessTokenProvider(IHttpClientFactory clients, TimeProvider clock)
    : ISchedulerAccessTokenProvider
{
    private const string MetadataTokenUrl =
        "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token";

    /// <summary>Vida assumida quando o provedor não anuncia <c>expires_in</c> (valor conservador).</summary>
    private static readonly TimeSpan UnknownLifetime = TimeSpan.FromSeconds(60);

    private sealed record CachedToken(string AccessToken, DateTimeOffset ExpiresAt);

    private readonly SemaphoreSlim _gate = new(1, 1);

    /// <summary>Par imutável trocado de forma atômica; nunca editado no lugar.</summary>
    private CachedToken? _cached;

    public async Task<string> GetAccessTokenAsync(CancellationToken ct = default)
    {
        var cached = Volatile.Read(ref _cached);
        if (cached is not null && clock.GetUtcNow() < cached.ExpiresAt) return cached.AccessToken;

        await _gate.WaitAsync(ct);
        try
        {
            cached = Volatile.Read(ref _cached);
            if (cached is not null && clock.GetUtcNow() < cached.ExpiresAt) return cached.AccessToken;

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

            var lifetime = root.TryGetProperty("expires_in", out var expiresProperty)
                           && expiresProperty.TryGetInt32(out var seconds)
                           && seconds > 0
                ? TimeSpan.FromSeconds(seconds)
                : UnknownLifetime;

            // Margem nunca maior que metade da vida anunciada: a expiração efetiva fica entre 50% e 100%
            // do prazo do provedor, e jamais depois dele.
            var margin = TimeSpan.FromTicks(Math.Min(TimeSpan.FromSeconds(60).Ticks, lifetime.Ticks / 2));
            Volatile.Write(ref _cached, new CachedToken(token!, clock.GetUtcNow().Add(lifetime - margin)));
            return token!;
        }
        finally
        {
            _gate.Release();
        }
    }

    public void Invalidate(string? accessToken)
    {
        var cached = Volatile.Read(ref _cached);
        if (cached is null) return;
        if (accessToken is not null && !string.Equals(cached.AccessToken, accessToken, StringComparison.Ordinal))
            return;

        // Só derruba a entrada recusada: um token novo obtido por outra thread permanece válido.
        Interlocked.CompareExchange<CachedToken?>(ref _cached, null, cached);
    }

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
///
/// Estratégia de 401: a credencial vem do cache de metadados e pode ser revogada ou vencer entre a leitura
/// e a chamada. Um 401 descarta apenas a credencial usada e repete a requisição uma única vez com um token
/// novo; um segundo 401 é falha recuperável (pendência), nunca laço ou vazamento do token em mensagens.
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
        for (var attempt = 1; ; attempt++)
        {
            var token = await tokens.GetAccessTokenAsync(ct);
            try
            {
                using var request = new HttpRequestMessage(method, url);
                request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
                if (json is not null)
                    request.Content = new StringContent(json, Encoding.UTF8, "application/json");

                var client = clients.CreateClient(HttpClientName);
                // Buffer pequeno: o retorno do job é limitado a três campos e o corpo precisa ser lido dentro
                // do prazo curto do cliente, junto com o tratamento de falha recuperável.
                var response = await client.SendAsync(request, ct);

                // Token do cache venceu/foi revogado entre a leitura e a chamada: descarta e repete uma vez.
                if (response.StatusCode == HttpStatusCode.Unauthorized && attempt == 1)
                {
                    response.Dispose();
                    tokens.Invalidate(token);
                    continue;
                }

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
    /// nos demais bancos um portão local do processo faz o mesmo papel. A pendência é registrada num
    /// registro próprio (não no JSON dos grupos) antes de qualquer I/O. Não abre transação nem varre
    /// grupos quando o Scheduler não está configurado.
    /// </summary>
    Task<SchedulerSyncResult> ReconcileAsync(CancellationToken ct = default);

    /// <summary>Lê a pendência persistida da instalação para o contrato da agenda.</summary>
    Task<SchedulerSyncDto> ReadStatusAsync(CancellationToken ct = default);
}

/// <summary>
/// deploy-custo-zero 2.3: mantém o job único do Cloud Scheduler alinhado à próxima janela efetiva. A agenda
/// salva é confirmada antes da chamada externa; a reconciliação é uma transação separada, então uma falha
/// ou rollback dela não desfaz a agenda. A pendência fica num registro próprio por instalação — marcar ou
/// limpar não reescreve as configurações dos grupos e não bloqueia quem edita preferências durante a rede.
///
/// O cron do Scheduler tem cinco campos (sem ano): um instante no passado só voltaria a casar no mesmo dia
/// e mês do ano seguinte. Por isso o alvo é reconferido depois de cada chamada externa, com o relógio real,
/// e reprojetado em tentativas limitadas; se o relógio continuar avançando, a pendência fica explícita.
/// </summary>
public sealed class RegistrationScheduleSchedulerSynchronizer(
    AppDbContext db,
    IRegistrationScheduleProjection projection,
    CloudSchedulerJobClient client,
    SchedulerOptions options,
    TimeProvider clock,
    ILogger<RegistrationScheduleSchedulerSynchronizer> logger)
    : IRegistrationScheduleSchedulerSynchronizer
{
    /// <summary>Trava de transação por instalação; hashtext mantém a chave estável e limitada a um int4.</summary>
    public const string AdvisoryLockSql =
        "SELECT pg_advisory_xact_lock(hashtext('futebol-atemporal:registration-schedule'))";

    /// <summary>Tentativas de projetar/armar quando o relógio avança durante as chamadas externas.</summary>
    private const int MaxArmAttempts = 3;

    /// <summary>Prazo do registro de pendência antes do I/O, independente do cancelamento do cliente.</summary>
    private static readonly TimeSpan PendingWriteTimeout = TimeSpan.FromSeconds(5);

    /// <summary>
    /// Fallback apenas para provedores sem trava de transação compartilhável (SQLite/dev). No PostgreSQL
    /// a serialização entre processos é exclusivamente a trava de transação, para não mascarar o pooler.
    /// </summary>
    private static readonly SemaphoreSlim LocalGate = new(1, 1);

    public async Task<SchedulerSyncResult> ReconcileAsync(CancellationToken ct = default)
    {
        // Caminho local sem Scheduler: nenhuma transação nem varredura de grupos.
        if (!options.IsConfigured) return SchedulerSyncResult.Synced;

        // Sinal durável ANTES do I/O: se o cliente cancelar ou o processo cair no meio da chamada externa,
        // a pendência já está gravada e a próxima leitura/repetição sabe que precisa reconciliar de novo.
        await TryMarkPendingBeforeIoAsync();

        if (db.Database.IsNpgsql())
            return await ReconcileWithAdvisoryLockAsync(ct);

        // SQLite/dev: serialização em processo, sem transação aberta durante a rede. Um "BEGIN IMMEDIATE"
        // manteria a trava de escrita do arquivo inteiro enquanto o Scheduler responde, impedindo quem
        // edita preferências; as escritas da pendência aqui são curtas e independentes.
        await LocalGate.WaitAsync(ct);
        try
        {
            return await ReconcileCoreAsync(ct);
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

        var state = await db.RegistrationScheduleSyncStates.AsNoTracking()
            .FirstOrDefaultAsync(item => item.Id == RegistrationScheduleSyncState.SingletonId, ct);

        return state is { Pending: true }
            ? new SchedulerSyncDto(true, string.IsNullOrWhiteSpace(state.Code)
                ? SchedulerSyncDto.SyncFailedCode
                : state.Code)
            : new SchedulerSyncDto(false, null);
    }

    private async Task<SchedulerSyncResult> ReconcileWithAdvisoryLockAsync(CancellationToken ct)
    {
        // Transação separada da gravação da agenda: um rollback daqui nunca desfaz o cron já aplicado nem
        // a agenda. A trava serializa reconciliações entre instâncias no PostgreSQL; nenhum FootballGroup
        // é escrito nesta transação — a trava não bloqueia quem edita preferências.
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        await db.Database.ExecuteSqlRawAsync(AdvisoryLockSql, ct);

        var sync = await ReconcileCoreAsync(ct);
        await transaction.CommitAsync(ct);
        return sync;
    }

    private async Task<SchedulerSyncResult> ReconcileCoreAsync(CancellationToken ct)
    {
        // Geração observada ANTES de projetar (leitura sem tracking): a limpeza só vale se nada marcou a
        // pendência depois daqui. Uma edição confirmada por outra requisição incrementa a geração e a
        // reconciliação antiga não pode apagar o sinal nem deixar o cron velho sem pendência.
        var observedGeneration = await ReadGenerationAsync(ct);

        for (var attempt = 1; ; attempt++)
        {
            try
            {
                var target = await projection.NextAsync(ct);
                var job = await client.GetAsync(ct);

                // O relógio pode ter avançado durante o GET. Um alvo que já venceu não pode ser armado:
                // o cron sem ano cairia no mesmo dia/mês do ano seguinte. Reprojetar transforma a janela
                // vencida no disparo de recuperação do próximo minuto (e o ciclo grava o aviso uma vez).
                if (target is not null && HasExpired(target))
                {
                    if (attempt < MaxArmAttempts) continue;
                    throw new SchedulerUnavailableException(
                        "A janela efetiva venceu durante a chamada ao Scheduler; a reconciliação será repetida.");
                }

                if (target is null)
                {
                    if (CloudSchedulerJobClient.IsEnabled(job.State))
                        await client.PauseAsync(ct);
                    else if (!CloudSchedulerJobClient.IsPaused(job.State))
                        throw new SchedulerUnavailableException(
                            $"O job do Scheduler está em {DescribeState(job.State)}; é preciso recuperá-lo antes de pausar ou retomar.");
                }
                else if (CloudSchedulerJobClient.IsPaused(job.State) || CloudSchedulerJobClient.IsEnabled(job.State))
                {
                    if (!string.Equals(job.Schedule, target.Cron, StringComparison.Ordinal))
                        await client.UpdateScheduleAsync(target.Cron, ct);
                    if (CloudSchedulerJobClient.IsPaused(job.State))
                        await client.ResumeAsync(ct);

                    // Confirma o instante depois do PATCH/resume: o cron só é válido se ainda estiver no
                    // futuro. Se o relógio virou durante a chamada, reprojeta e rearma (limitado).
                    if (HasExpired(target))
                    {
                        if (attempt < MaxArmAttempts) continue;
                        throw new SchedulerUnavailableException(
                            "A janela efetiva venceu depois da atualização do job; a reconciliação será repetida.");
                    }
                }
                else
                {
                    // UPDATE_FAILED/DISABLED exigem o procedimento documentado do operador; não mascara
                    // a condição tentando atualizar um job que o provedor não consegue confirmar.
                    throw new SchedulerUnavailableException(
                        $"O job do Scheduler está em {DescribeState(job.State)}; é preciso recuperá-lo antes de atualizar o cron.");
                }

                // Limpeza condicional à geração observada antes da projeção. Se outra marcação aconteceu
                // durante o I/O (agenda nova confirmada), a pendência permanece e a próxima reconciliação
                // reaplica o estado confirmado — nunca se apaga um sinal mais novo.
                if (!await TryClearPendingAsync(observedGeneration, ct))
                {
                    logger.LogInformation(
                        "A pendência do Scheduler foi marcada de novo durante a reconciliação; permanece para a próxima execução.");
                    return await CurrentStatusAsync(ct);
                }

                return SchedulerSyncResult.Synced;
            }
            catch (SchedulerUnavailableException ex)
            {
                logger.LogWarning(
                    "Reconciliação do job do Scheduler ficou pendente: {Reason}", ex.Message);
                await TryMarkPendingAsync(ct);
                return SchedulerSyncResult.PendingSync;
            }
            catch (Exception ex) when (ex is HttpRequestException or IOException or JsonException)
            {
                logger.LogWarning(
                    "Reconciliação do job do Scheduler ficou pendente: {Reason}", ex.Message);
                await TryMarkPendingAsync(ct);
                return SchedulerSyncResult.PendingSync;
            }
        }
    }

    private bool HasExpired(RegistrationScheduleFireTarget target) => clock.GetUtcNow() >= target.FireAt;

    private static string DescribeState(string? state)
        => string.IsNullOrWhiteSpace(state) ? "estado desconhecido" : state;

    /// <summary>
    /// Grava a pendência antes do I/O com prazo próprio: o cancelamento do cliente não pode apagar o sinal
    /// de recuperação de uma edição já confirmada. Uma falha aqui é registrada e a reconciliação segue —
    /// a própria reconciliação volta a marcar a pendência quando o provedor falhar.
    /// </summary>
    private async Task TryMarkPendingBeforeIoAsync()
    {
        using var deadline = new CancellationTokenSource(PendingWriteTimeout);
        try
        {
            if (!await TryMarkPendingAsync(deadline.Token))
                logger.LogWarning(
                    "A pendência do Scheduler não pôde ser registrada antes do I/O; a reconciliação segue.");
        }
        catch (OperationCanceledException)
        {
            logger.LogWarning(
                "Não foi possível registrar a pendência do Scheduler antes do I/O dentro de {Timeout}s.",
                PendingWriteTimeout.TotalSeconds);
        }
        catch (Exception ex)
        {
            // Melhor esforço: sem o sinal antecipado a reconciliação segue e volta a marcar se o provedor falhar.
            logger.LogWarning(ex,
                "Não foi possível registrar a pendência do Scheduler antes do I/O; a reconciliação segue.");
        }
    }

    /// <summary>
    /// Marca a pendência com um UPSERT atômico (a mesma sintaxe vale no SQLite e no PostgreSQL): a geração
    /// cresce no próprio comando, então marcar de novo nunca é um no-op e uma reconciliação antiga sempre
    /// perde a condição de limpeza. A linha única nasce aqui, sem corrida de criação. Nunca toca no
    /// SettingsJson dos grupos e nunca rastreia a entidade no contexto.
    ///
    /// A coluna da expressão é qualificada pelo nome da tabela: no PostgreSQL, o <c>DO UPDATE</c> enxerga
    /// tanto a linha alvo quanto <c>EXCLUDED</c> e a referência sem qualificação falha com SQLSTATE 42702
    /// (column reference "Generation" is ambiguous). A qualificação é aceita pelo SQLite.
    /// </summary>
    private async Task<bool> TryMarkPendingAsync(CancellationToken ct)
        => await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO "RegistrationScheduleSyncStates" ("Id", "Pending", "Code", "Generation", "UpdatedAt")
            VALUES ({RegistrationScheduleSyncState.SingletonId}, {true}, {SchedulerSyncDto.SyncFailedCode}, {1L}, {clock.GetUtcNow()})
            ON CONFLICT ("Id") DO UPDATE SET
                "Pending" = {true},
                "Code" = {SchedulerSyncDto.SyncFailedCode},
                "Generation" = "RegistrationScheduleSyncStates"."Generation" + {1L},
                "UpdatedAt" = {clock.GetUtcNow()}
            """, ct) > 0;

    /// <summary>
    /// Lê a geração sem tracking, antes de projetar. Zero quando a linha ainda não existe (primeira execução
    /// antes da marcação) — e nesse caso a limpeza condicional simplesmente não casa nenhuma linha.
    /// </summary>
    private async Task<long> ReadGenerationAsync(CancellationToken ct)
        => await db.RegistrationScheduleSyncStates.AsNoTracking()
            .Where(item => item.Id == RegistrationScheduleSyncState.SingletonId)
            .Select(item => item.Generation)
            .FirstOrDefaultAsync(ct);

    /// <summary>
    /// Limpa somente a geração observada antes da projeção e que ainda esteja pendente. Uma marcação mais
    /// nova (agenda confirmada durante o I/O) mantém a pendência para a próxima reconciliação.
    /// </summary>
    private async Task<bool> TryClearPendingAsync(long observedGeneration, CancellationToken ct)
        => await db.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE "RegistrationScheduleSyncStates"
            SET "Pending" = {false},
                "Code" = NULL,
                "UpdatedAt" = {clock.GetUtcNow()}
            WHERE "Id" = {RegistrationScheduleSyncState.SingletonId}
              AND "Generation" = {observedGeneration}
              AND "Pending" = {true}
            """, ct) > 0;

    /// <summary>Relê o estado depois de uma limpeza recusada, sem inventar pendência que já não existe.</summary>
    private async Task<SchedulerSyncResult> CurrentStatusAsync(CancellationToken ct)
    {
        var status = await ReadStatusAsync(ct);
        return status.Pending
            ? new SchedulerSyncResult(true, status.Code ?? SchedulerSyncDto.SyncFailedCode)
            : SchedulerSyncResult.Synced;
    }
}
