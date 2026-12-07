using System.Collections.Concurrent;
using System.Globalization;
using System.Net;
using System.Text;
using System.Text.Json;
using FutebolAtemporal.Domain.Services;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.Http;
using Npgsql;
using Xunit.Sdk;

namespace FutebolAtemporal.Api.Tests;

/// <summary>
/// deploy-custo-zero 2.1: harness do contrato "Scheduler acompanha a agenda do app".
///
/// O teste substitui o handler primário de todo cliente criado pelo IHttpClientFactory por
/// <see cref="SchedulerStub"/> e observa o pedido HTTP que sairia para o Cloud Scheduler. Assim o
/// contrato verificado é o do fio (PATCH com updateMask=schedule e somente {"schedule":"..."}),
/// sem depender de um cliente Google real nem de credenciais. Se a produção de 2.2/2.3 ainda não
/// existir, nenhuma chamada é capturada e o cenário falha com diagnóstico explícito.
///
/// Seams esperados na produção:
/// - Reconciliar após salvar a agenda, ao liberar a próxima ocorrência (término/cancelamento) e ao
///   final do POST interno do Scheduler.
/// - Um job HTTP por instalação, com cron UTC de 5 campos: minuto hora dia mês *.
/// - PATCH no job com ?updateMask=schedule e corpo apenas {"schedule":"..."}; nunca timeZone,
///   httpTarget, retryConfig, cabeçalho do gatilho ou outros campos.
/// - Pausar sem janela elegível e retomar quando a agenda volta a ter janela.
/// - Configuração pública: RegistrationSchedule:Scheduler:{ProjectId,Location,JobName,BaseUrl}
///   (BaseUrl é opcional; sem ela o endpoint público do Cloud Scheduler é usado).
/// - O cliente HTTP deve vir do IHttpClientFactory e a credencial da identidade padrão deve ser
///   resolvida por um seam substituível no DI; o teste não usa credenciais Google reais.
/// - DTO da agenda com schedulerSync { pending, code }; código estável scheduler_sync_failed.
/// - O cabeçalho X-Registration-Schedule-Secret nunca sai no pedido ao Scheduler.
/// </summary>
internal static class SchedulerContractDefaults
{
    public const string AdminPhone = "11999999999";
    public const string TriggerSecret = "segredo-do-agendador-teste-2-1-alta-entropia";
    public const string SecretHeader = "X-Registration-Schedule-Secret";
    public const string RunPath = "/internal/registration-openings/run";
    public const string PendingCode = "scheduler_sync_failed";
    public const string SyncField = "schedulerSync";

    // Sexta, 04/12/2026 12:00 em São Paulo.
    public static readonly DateTimeOffset Friday = new(2026, 12, 4, 15, 0, 0, TimeSpan.Zero);
    // Terça, 08/12/2026 12:00 em São Paulo; próxima partida na quinta, 10/12, 20:00.
    public static readonly DateTimeOffset MonthlyOpens = new(2026, 12, 8, 15, 0, 0, TimeSpan.Zero);
    public static readonly DateTimeOffset CasualOpens = new(2026, 12, 9, 15, 0, 0, TimeSpan.Zero);
    public static readonly DateTimeOffset NextKickoff = new(2026, 12, 10, 23, 0, 0, TimeSpan.Zero);
    public static readonly DateTimeOffset FollowingMonthOpens = new(2026, 12, 15, 15, 0, 0, TimeSpan.Zero);

    public static void Apply(IWebHostBuilder builder)
    {
        builder.UseSetting("Seed:AdminPhone", AdminPhone);
        // Cloud Run: o worker periódico fica desligado; o ciclo roda no POST do Scheduler.
        builder.UseSetting("RegistrationSchedule:WorkerEnabled", "false");
        builder.UseSetting("RegistrationSchedule:TriggerSecret", TriggerSecret);
        // Configuração pública do job. A credencial continua vindo da identidade padrão da API.
        builder.UseSetting("RegistrationSchedule:Scheduler:ProjectId", "futebol-atemporal-test");
        builder.UseSetting("RegistrationSchedule:Scheduler:Location", "us-east1");
        builder.UseSetting("RegistrationSchedule:Scheduler:JobName", "registration-openings");
        builder.UseSetting("RegistrationSchedule:Scheduler:BaseUrl", "https://scheduler.test/");
    }

    public static object Schedule(
        bool enabled = true,
        string monthlyTime = "12:00",
        string casualTime = "12:00",
        string matchTime = "20:00",
        int limit = 14) => new
    {
        enabled,
        matchDay = (int)DayOfWeek.Thursday,
        matchTime,
        location = "Arena Pombal",
        title = "Pelada de quinta",
        playerLimit = limit,
        monthlyOpenDay = (int)DayOfWeek.Tuesday,
        monthlyOpenTime = monthlyTime,
        casualOpenDay = (int)DayOfWeek.Wednesday,
        casualOpenTime = casualTime,
        autoPromoteWaitlist = true,
    };

    public static string GroupSettingsJson(string monthlyTime = "12:00", string casualTime = "12:00")
    {
        var settings = new GroupSettings
        {
            RegistrationSchedule = new RegistrationScheduleSettings
            {
                Enabled = true,
                MatchDay = DayOfWeek.Thursday,
                MatchTime = "20:00",
                Location = "Arena Pombal",
                Title = "Pelada de quinta",
                PlayerLimit = 14,
                MonthlyOpenDay = DayOfWeek.Tuesday,
                MonthlyOpenTime = monthlyTime,
                CasualOpenDay = DayOfWeek.Wednesday,
                CasualOpenTime = casualTime,
            }
        };
        return settings.ToJson();
    }

    /// <summary>Cron de 5 campos em UTC para um instante único (dia da semana *).</summary>
    public static string CronFor(DateTimeOffset instant)
    {
        var utc = instant.ToUniversalTime();
        return $"{utc.Minute} {utc.Hour} {utc.Day} {utc.Month} *";
    }

    public static void AssertCron(string expected, string? actual, string context)
    {
        if (string.IsNullOrWhiteSpace(actual))
            throw new XunitException(
                $"Contrato deploy-custo-zero / registration-openings ('Scheduler acompanha a agenda do app'): {context} "
                + $"deveria deixar o job com o cron UTC '{expected}', mas nenhum cron foi observado no pedido remoto. "
                + "A produção de 2.2/2.3 ainda não existe; esta falha é esperada.");

        var expectedFields = expected.Split(' ', StringSplitOptions.RemoveEmptyEntries);
        var actualFields = actual.Split(' ', StringSplitOptions.RemoveEmptyEntries);
        if (actualFields.Length != 5)
            throw new XunitException(
                $"Contrato .../registration-openings: o cron do Cloud Scheduler deve ter 5 campos "
                + $"(minuto hora dia mês *), mas veio '{actual}' em {context}.");

        for (var index = 0; index < 4; index++)
        {
            Assert.True(
                int.TryParse(expectedFields[index], NumberStyles.None, CultureInfo.InvariantCulture, out var expectedValue)
                && int.TryParse(actualFields[index], NumberStyles.None, CultureInfo.InvariantCulture, out var actualValue)
                && expectedValue == actualValue,
                $"Contrato .../registration-openings: o campo {index + 1} do cron deveria ser "
                + $"{expectedFields[index]} (UTC) em {context}, mas veio '{actual}'.");
        }

        Assert.Equal("*", actualFields[4]);
    }

    public static XunitException MissingSchedulerCall(string context, string expected, SchedulerStub stub)
        => new(
            $"Contrato deploy-custo-zero / registration-openings ('Scheduler acompanha a agenda do app'): {context} "
            + $"deveria {expected}, mas nenhuma chamada correspondente foi capturada. "
            + "A implementação das tarefas 2.2/2.3 ainda não existe; esta falha é esperada. "
            + $"Chamadas observadas: {stub.DescribeCalls()}.");
}

/// <summary>Relógio controlado pelos cenários; a produção recebe este <see cref="TimeProvider"/>.</summary>
internal sealed class SchedulerTestClock(DateTimeOffset now) : TimeProvider
{
    public DateTimeOffset Now { get; set; } = now;

    public override DateTimeOffset GetUtcNow() => Now;
}

internal sealed record SchedulerCall(
    string Method,
    string Uri,
    string? Body,
    IReadOnlyDictionary<string, string[]> Headers);

/// <summary>
/// Adaptador falso do Scheduler no nível do transporte: captura o pedido, simula falha/atraso e
/// responde apenas com nome, estado e horário do job (o retorno limitado exigido pelo desenho).
/// </summary>
internal sealed class SchedulerStub : HttpMessageHandler
{
    private readonly ConcurrentQueue<SchedulerCall> _calls = new();
    private readonly TimeSpan _holdUpdates;
    private readonly bool _holdFirstUpdateUntilReleased;
    private readonly TaskCompletionSource _firstUpdate = new(TaskCreationOptions.RunContinuationsAsynchronously);
    private readonly TaskCompletionSource _releaseFirstUpdate = new(TaskCreationOptions.RunContinuationsAsynchronously);
    private int _activeUpdates;
    private int _failNextUpdates;
    private int _maxConcurrentUpdates;
    private int _updateEntries;
    private string _state = "ENABLED";
    private string _schedule = "0 0 1 1 *";

    public SchedulerStub(TimeSpan? holdUpdates = null, bool holdFirstUpdateUntilReleased = false)
    {
        _holdUpdates = holdUpdates ?? TimeSpan.Zero;
        _holdFirstUpdateUntilReleased = holdFirstUpdateUntilReleased;
    }

    public IReadOnlyList<SchedulerCall> Calls => _calls.ToArray();

    /// <summary>
    /// Gancho opcional executado a cada pedido ao Scheduler (depois de registrar a chamada). Os cenários de
    /// relógio avançando durante I/O usam o gancho para mover o <see cref="SchedulerTestClock"/> dentro da
    /// própria chamada externa.
    /// </summary>
    public Action? OnCall { get; set; }

    public IReadOnlyList<SchedulerCall> Updates => Calls.Where(call => call.Method == "PATCH").ToList();

    public IReadOnlyList<SchedulerCall> Pauses => Calls.Where(call => SchedulerUrl.IsPause(call.Uri)).ToList();

    public IReadOnlyList<SchedulerCall> Resumes => Calls.Where(call => SchedulerUrl.IsResume(call.Uri)).ToList();

    public int MaxConcurrentUpdates => Volatile.Read(ref _maxConcurrentUpdates);

    public string? LastSchedule
        => Updates.Select(call => ParseSchedule(call.Body)).LastOrDefault(schedule => schedule is not null);

    /// <summary>As próximas N atualizações falham com 503, como um Scheduler externo indisponível.</summary>
    public void FailNextUpdates(int count) => Interlocked.Exchange(ref _failNextUpdates, count);

    /// <summary>Libera o primeiro PATCH retido em <c>holdFirstUpdateUntilReleased</c>.</summary>
    public void ReleaseFirstUpdate() => _releaseFirstUpdate.TrySetResult();

    public void ClearCalls()
    {
        while (_calls.TryDequeue(out _))
        {
        }
    }

    public async Task WaitForFirstUpdateAsync(TimeSpan timeout)
    {
        using var cancellation = new CancellationTokenSource(timeout);
        try
        {
            await _firstUpdate.Task.WaitAsync(cancellation.Token);
        }
        catch (OperationCanceledException)
        {
            throw new XunitException(
                "Contrato deploy-custo-zero / registration-openings: o cenário de concorrência esperava que o "
                + "salvamento da agenda chegasse ao Scheduler, mas nenhum PATCH foi capturado em "
                + $"{timeout.TotalSeconds:0}s. A produção de 2.3 ainda não existe; esta falha é esperada. "
                + $"Chamadas observadas: {DescribeCalls()}.");
        }
    }

    public string DescribeCalls()
        => _calls.IsEmpty
            ? "(nenhuma chamada HTTP de saída foi capturada)"
            : string.Join(" | ", _calls.Select(call => $"{call.Method} {call.Uri}"));

    public void AssertNoTriggerSecret(string secret)
    {
        foreach (var call in Calls)
        {
            Assert.DoesNotContain(secret, call.Uri);

            foreach (var header in call.Headers)
            {
                Assert.False(
                    string.Equals(header.Key, SchedulerContractDefaults.SecretHeader, StringComparison.OrdinalIgnoreCase),
                    $"Contrato .../registration-openings: o pedido ao Scheduler não pode levar o cabeçalho "
                    + $"{SchedulerContractDefaults.SecretHeader} ({call.Method} {call.Uri}).");

                foreach (var value in header.Value)
                {
                    Assert.False(value.Contains(secret, StringComparison.Ordinal),
                        "Contrato .../registration-openings: a credencial HTTP do gatilho não pode aparecer em "
                        + $"cabeçalho do pedido ao Scheduler ({call.Method} {call.Uri}).");
                }
            }

            if (call.Body is not null)
                Assert.False(call.Body.Contains(secret, StringComparison.Ordinal),
                    "Contrato .../registration-openings: a credencial HTTP do gatilho não pode aparecer no corpo "
                    + $"do pedido ao Scheduler ({call.Method} {call.Uri}).");
        }
    }

    /// <summary>Criar e excluir jobs é do operador; a reconciliação só atualiza, pausa ou retoma.</summary>
    public void AssertNoJobCreationOrDeletion()
    {
        var forbidden = Calls
            .Where(call => call.Method == "DELETE"
                || (call.Method == "POST"
                    && !SchedulerUrl.IsPause(call.Uri)
                    && !SchedulerUrl.IsResume(call.Uri)))
            .ToList();
        Assert.True(forbidden.Count == 0,
            "Contrato .../registration-openings: a reconciliação não pode criar nem excluir o job do Scheduler; "
            + $"chamadas proibidas: {string.Join(" | ", forbidden.Select(call => $"{call.Method} {call.Uri}"))}.");
    }

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var uri = request.RequestUri?.ToString() ?? string.Empty;
        var body = request.Content is null ? null : await request.Content.ReadAsStringAsync(cancellationToken);

        if (IsSchedulerRequest(uri))
        {
            var headers = new Dictionary<string, string[]>(StringComparer.OrdinalIgnoreCase);
            foreach (var header in request.Headers)
                headers[header.Key] = header.Value.ToArray();
            if (request.Content is not null)
            {
                foreach (var header in request.Content.Headers)
                    headers[header.Key] = header.Value.ToArray();
            }

            _calls.Enqueue(new SchedulerCall(request.Method.Method, uri, body, headers));

            OnCall?.Invoke();

            if (SchedulerUrl.IsPause(uri))
            {
                _state = "PAUSED";
                return Json(HttpStatusCode.OK, JobJson());
            }

            if (SchedulerUrl.IsResume(uri))
            {
                _state = "ENABLED";
                return Json(HttpStatusCode.OK, JobJson());
            }

            if (request.Method == HttpMethod.Patch)
            {
                var active = Interlocked.Increment(ref _activeUpdates);
                var entry = Interlocked.Increment(ref _updateEntries);
                UpdateMaxConcurrency(active);
                _firstUpdate.TrySetResult();
                try
                {
                    if (entry == 1 && _holdFirstUpdateUntilReleased)
                    {
                        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(20));
                        try
                        {
                            await _releaseFirstUpdate.Task.WaitAsync(timeout.Token);
                        }
                        catch (OperationCanceledException)
                        {
                            // O teste libera o portão; o timeout só evita um host preso em caso de bug.
                        }
                    }
                    else if (_holdUpdates > TimeSpan.Zero)
                    {
                        await Task.Delay(_holdUpdates, cancellationToken);
                    }

                    if (ShouldFailUpdate())
                        return Json(HttpStatusCode.ServiceUnavailable,
                            """{"error":{"code":503,"message":"scheduler unavailable"}}""");

                    if (ParseSchedule(body) is { } schedule)
                        _schedule = schedule;

                    return Json(HttpStatusCode.OK, JobJson());
                }
                finally
                {
                    Interlocked.Decrement(ref _activeUpdates);
                }
            }

            return request.Method == HttpMethod.Get
                ? Json(HttpStatusCode.OK, JobJson())
                : Json(HttpStatusCode.MethodNotAllowed, """{"error":{"code":405}}""");
        }

        if (IsTokenRequest(uri))
            return Json(HttpStatusCode.OK,
                """{"access_token":"test-access-token","expires_in":3600,"token_type":"Bearer"}""");

        return Json(HttpStatusCode.NotFound, """{"error":{"code":404}}""");
    }

    protected override void Dispose(bool disposing)
    {
        // O HttpClientFactory compartilha e pode descartar a cadeia ao trocar de handler; este stub
        // precisa sobreviver durante todo o teste.
    }

    private bool ShouldFailUpdate()
    {
        while (true)
        {
            var current = Volatile.Read(ref _failNextUpdates);
            if (current <= 0) return false;
            if (Interlocked.CompareExchange(ref _failNextUpdates, current - 1, current) == current) return true;
        }
    }

    private void UpdateMaxConcurrency(int active)
    {
        while (true)
        {
            var current = Volatile.Read(ref _maxConcurrentUpdates);
            if (active <= current) return;
            if (Interlocked.CompareExchange(ref _maxConcurrentUpdates, active, current) == current) return;
        }
    }

    private string JobJson()
        => $"{{\"name\":\"projects/futebol-atemporal-test/locations/us-east1/jobs/registration-openings\","
           + $"\"state\":\"{_state}\",\"schedule\":\"{_schedule}\"}}";

    private static HttpResponseMessage Json(HttpStatusCode status, string body) => new(status)
    {
        Content = new StringContent(body, Encoding.UTF8, "application/json")
    };

    private static bool IsSchedulerRequest(string uri)
        => uri.Contains("/jobs", StringComparison.OrdinalIgnoreCase)
           && (uri.Contains("cloudscheduler", StringComparison.OrdinalIgnoreCase)
               || uri.Contains("scheduler.test", StringComparison.OrdinalIgnoreCase)
               || uri.Contains("/v1/projects/", StringComparison.OrdinalIgnoreCase));

    private static bool IsTokenRequest(string uri)
        => uri.Contains("oauth2", StringComparison.OrdinalIgnoreCase)
           || uri.Contains("metadata", StringComparison.OrdinalIgnoreCase)
           || uri.Contains("/token", StringComparison.OrdinalIgnoreCase);

    private static string? ParseSchedule(string? body)
    {
        if (string.IsNullOrWhiteSpace(body)) return null;
        try
        {
            using var document = JsonDocument.Parse(body);
            return document.RootElement.ValueKind == JsonValueKind.Object
                   && document.RootElement.TryGetProperty("schedule", out var schedule)
                   && schedule.ValueKind == JsonValueKind.String
                ? schedule.GetString()
                : null;
        }
        catch (JsonException)
        {
            return null;
        }
    }
}

internal static class SchedulerUrl
{
    public static bool IsPause(string uri)
        => uri.Contains(":pause", StringComparison.OrdinalIgnoreCase)
           || uri.Contains("%3Apause", StringComparison.OrdinalIgnoreCase);

    public static bool IsResume(string uri)
        => uri.Contains(":resume", StringComparison.OrdinalIgnoreCase)
           || uri.Contains("%3Aresume", StringComparison.OrdinalIgnoreCase);
}

/// <summary>Substitui o handler primário de todo cliente do IHttpClientFactory pelo adaptador falso.</summary>
internal sealed class SchedulerHandlerFilter(SchedulerStub stub) : IHttpMessageHandlerBuilderFilter
{
    public Action<HttpMessageHandlerBuilder> Configure(Action<HttpMessageHandlerBuilder> next)
        => builder =>
        {
            next(builder);
            builder.PrimaryHandler = stub;
        };
}

/// <summary>
/// Sinaliza que uma requisição entrou no pipeline, antes de qualquer trava de banco. O cenário de
/// concorrência usa isso para garantir que a segunda instância já começou a atender antes de liberar
/// o primeiro PATCH; sem o sinal, uma liberação cedo demais poderia esconder a falta de trava.
/// </summary>
internal sealed class RequestStartSignal : IStartupFilter
{
    private int _count;

    public int Count => Volatile.Read(ref _count);

    public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next)
        => application =>
        {
            application.Use(async (context, nextMiddleware) =>
            {
                Interlocked.Increment(ref _count);
                await nextMiddleware();
            });
            next(application);
        };

    public async Task WaitForCountAsync(int expected, TimeSpan timeout)
    {
        var deadline = DateTime.UtcNow + timeout;
        while (Count < expected)
        {
            if (DateTime.UtcNow >= deadline)
                throw new XunitException(
                    $"Contrato .../registration-openings: o cenário de concorrência esperava {expected} requisições "
                    + $"no pipeline, mas apenas {Count} chegaram em {timeout.TotalSeconds:0}s.");
            await Task.Delay(20);
        }
    }
}

internal static class SchedulerAssertions
{
    /// <summary>O pedido remoto só pode alterar o campo schedule, via updateMask, no PATCH do job.</summary>
    public static void OnlySchedule(SchedulerCall call)
    {
        Assert.Equal("PATCH", call.Method);
        Assert.True(call.Uri.Contains("updateMask=schedule", StringComparison.OrdinalIgnoreCase),
            $"Contrato .../registration-openings: a atualização do job deve usar updateMask=schedule, "
            + $"mas veio {call.Method} {call.Uri}.");
        Assert.False(string.IsNullOrWhiteSpace(call.Body),
            $"Contrato .../registration-openings: o PATCH do Scheduler deve levar o corpo com schedule, "
            + $"mas veio vazio ({call.Uri}).");

        using var document = JsonDocument.Parse(call.Body!);
        Assert.Equal(JsonValueKind.Object, document.RootElement.ValueKind);
        var properties = document.RootElement.EnumerateObject().Select(property => property.Name).ToArray();
        Assert.Equal(1, properties.Length);
        Assert.Equal("schedule", properties[0]);
        Assert.Equal(JsonValueKind.String, document.RootElement.GetProperty("schedule").ValueKind);
    }

    public static void Pause(SchedulerCall call)
    {
        Assert.Equal("POST", call.Method);
        Assert.True(SchedulerUrl.IsPause(call.Uri),
            $"Contrato .../registration-openings: o job sem janela elegível deve ser pausado com "
            + $"POST ...:pause, mas veio {call.Method} {call.Uri}.");
    }

    public static void Resume(SchedulerCall call)
    {
        Assert.Equal("POST", call.Method);
        Assert.True(SchedulerUrl.IsResume(call.Uri),
            $"Contrato .../registration-openings: a agenda reativada deve retomar o job com "
            + $"POST ...:resume, mas veio {call.Method} {call.Uri}.");
    }

    /// <summary>A pendência de sincronização é exposta com código estável e sem segredos.</summary>
    public static void SyncPending(JsonElement body, bool pending, string context)
    {
        if (!body.TryGetProperty(SchedulerContractDefaults.SyncField, out var sync)
            || sync.ValueKind != JsonValueKind.Object)
        {
            throw new XunitException(
                $"Contrato deploy-custo-zero / registration-openings: {context} deveria expor "
                + $"{SchedulerContractDefaults.SyncField} com pending={pending.ToString().ToLowerInvariant()} e "
                + $"código estável, mas o campo não veio no corpo. Corpo: {body.GetRawText()}. "
                + "A produção de 2.3 ainda não existe; esta falha é esperada.");
        }

        if (!sync.TryGetProperty("pending", out var pendingProperty)
            || pendingProperty.ValueKind is not (JsonValueKind.True or JsonValueKind.False))
        {
            throw new XunitException(
                $"Contrato .../registration-openings: {context} deveria expor "
                + $"{SchedulerContractDefaults.SyncField}.pending booleano. Corpo: {body.GetRawText()}.");
        }

        Assert.Equal(pending, pendingProperty.GetBoolean());

        if (pending)
        {
            if (!sync.TryGetProperty("code", out var code) || code.ValueKind != JsonValueKind.String)
            {
                throw new XunitException(
                    $"Contrato .../registration-openings: {context} deveria expor um código estável em "
                    + $"{SchedulerContractDefaults.SyncField}.code, sem segredos. Corpo: {body.GetRawText()}.");
            }

            Assert.Equal(SchedulerContractDefaults.PendingCode, code.GetString());
        }
    }
}

internal static class SchedulerHttp
{
    public static async Task<JsonElement> ReadAsync(HttpResponseMessage response)
    {
        var raw = await response.Content.ReadAsStringAsync();
        if (!response.IsSuccessStatusCode)
        {
            throw new XunitException(
                $"Contrato deploy-custo-zero / registration-openings: esperado sucesso em "
                + $"{response.RequestMessage?.Method} {response.RequestMessage?.RequestUri}, mas veio "
                + $"{(int)response.StatusCode} {response.StatusCode}. Corpo: {raw}");
        }

        // O segredo do gatilho não pode voltar no corpo de nenhuma resposta da agenda.
        Assert.DoesNotContain(SchedulerContractDefaults.TriggerSecret, raw);

        using var document = JsonDocument.Parse(raw);
        return document.RootElement.Clone();
    }

    public static async Task<HttpResponseMessage> SendTriggerAsync(HttpClient client)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, SchedulerContractDefaults.RunPath);
        request.Headers.TryAddWithoutValidation(SchedulerContractDefaults.SecretHeader, SchedulerContractDefaults.TriggerSecret);
        return await client.SendAsync(request);
    }

    public static async Task AssertNoContentAsync(HttpResponseMessage response)
    {
        if (response.StatusCode == HttpStatusCode.NoContent) return;
        var body = await response.Content.ReadAsStringAsync();
        throw new XunitException(
            $"Contrato deploy-custo-zero / registration-openings: POST {SchedulerContractDefaults.RunPath} "
            + $"com credencial válida deveria responder 204 depois de persistir, mas veio "
            + $"{(int)response.StatusCode} {response.StatusCode}. Corpo: {body}");
    }
}

/// <summary>
/// PostgreSQL descartável, reproduzível sem Neon: usa um servidor informado por
/// FUTEBOLATEMPORAL_TEST_POSTGRES, cria um banco exclusivo por execução, aplica as migrações no
/// start do host e o destrói no fim. Sem a variável o caso é ignorado; com
/// FUTEBOLATEMPORAL_REQUIRE_POSTGRES=1 a ausência vira falha explícita para o gate.
/// </summary>
internal sealed class PostgresTestDatabase : IAsyncDisposable
{
    public const string ServerEnvironmentVariable = "FUTEBOLATEMPORAL_TEST_POSTGRES";
    public const string RequiredEnvironmentVariable = "FUTEBOLATEMPORAL_REQUIRE_POSTGRES";

    public const string SkipMessage =
        "Caso PostgreSQL descartável ignorado: defina FUTEBOLATEMPORAL_TEST_POSTGRES com uma conexão de servidor "
        + "(ex.: Host=localhost;Port=5432;Username=postgres;Password=postgres;Database=postgres) ou suba "
        + "`docker run --rm -e POSTGRES_PASSWORD=postgres -p 5432:5432 postgres:16`. "
        + "O teste cria e destrói um banco próprio, sem Neon e sem tocar em dados existentes. "
        + "Para exigir o caso no gate, defina FUTEBOLATEMPORAL_REQUIRE_POSTGRES=1.";

    private readonly string _adminConnectionString;
    private readonly string _databaseName;

    private PostgresTestDatabase(string adminConnectionString, string databaseName, string connectionString)
    {
        _adminConnectionString = adminConnectionString;
        _databaseName = databaseName;
        ConnectionString = connectionString;
    }

    public string ConnectionString { get; }

    public static async Task<PostgresTestDatabase?> TryCreateAsync(CancellationToken cancellationToken = default)
    {
        var server = Environment.GetEnvironmentVariable(ServerEnvironmentVariable);
        if (string.IsNullOrWhiteSpace(server))
        {
            if (IsRequired())
                throw new XunitException("Contrato .../registration-openings: " + SkipMessage);
            return null;
        }

        NpgsqlConnectionStringBuilder admin;
        try
        {
            admin = new NpgsqlConnectionStringBuilder(server) { Database = "postgres" };
        }
        catch (Exception exception)
        {
            throw new XunitException(
                $"Contrato .../registration-openings: {ServerEnvironmentVariable} não é uma conexão Npgsql válida: "
                + exception.Message);
        }

        var databaseName = $"fa_sched_{Guid.NewGuid():N}";
        try
        {
            await using var connection = new NpgsqlConnection(admin.ConnectionString);
            await connection.OpenAsync(cancellationToken);
            await using var command = new NpgsqlCommand($"CREATE DATABASE \"{databaseName}\"", connection);
            await command.ExecuteNonQueryAsync(cancellationToken);
        }
        catch (Exception exception)
        {
            throw new XunitException(
                $"Contrato .../registration-openings: não foi possível criar o banco PostgreSQL descartável "
                + $"em {ServerEnvironmentVariable}. {exception.Message} Caso reproduzível sem Neon: "
                + SkipMessage);
        }

        var database = new NpgsqlConnectionStringBuilder(server) { Database = databaseName };
        return new PostgresTestDatabase(admin.ConnectionString, databaseName, database.ConnectionString);
    }

    public async ValueTask DisposeAsync()
    {
        try
        {
            await using var connection = new NpgsqlConnection(_adminConnectionString);
            await connection.OpenAsync();

            await using (var terminate = new NpgsqlCommand(
                "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = @name AND pid <> pg_backend_pid()",
                connection))
            {
                terminate.Parameters.AddWithValue("name", _databaseName);
                await terminate.ExecuteNonQueryAsync();
            }

            await using var drop = new NpgsqlCommand($"DROP DATABASE IF EXISTS \"{_databaseName}\"", connection);
            await drop.ExecuteNonQueryAsync();
        }
        catch (Exception exception)
        {
            throw new XunitException(
                $"Contrato .../registration-openings: o banco PostgreSQL descartável {_databaseName} não pôde ser "
                + $"removido; remova-o manualmente. {exception.Message}");
        }
    }

    private static bool IsRequired()
    {
        var value = Environment.GetEnvironmentVariable(RequiredEnvironmentVariable);
        return string.Equals(value, "1", StringComparison.OrdinalIgnoreCase)
               || string.Equals(value, "true", StringComparison.OrdinalIgnoreCase);
    }
}
