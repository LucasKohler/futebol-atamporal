using System.Net;
using System.Net.Http.Json;
using FutebolAtemporal.Application.Payments;
using FutebolAtemporal.Domain.Services;
using FutebolAtemporal.Infrastructure;
using FutebolAtemporal.Infrastructure.MercadoPago;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;

namespace FutebolAtemporal.Api.Tests;

/// <summary>
/// Contrato de configuração do bundle <c>MercadoPago__CredentialsJson</c>
/// (design "Seis versões de segredo", tarefa 3.1).
///
/// O bundle é um JSON com apenas <c>accessToken</c> e <c>webhookSecret</c>:
/// - quando presente, é a fonte autoritativa e vence as configurações legadas;
/// - os dois campos são obrigatórios e não podem ser vazios;
/// - JSON inválido ou incompleto impede a inicialização, sem ecoar valores;
/// - sem bundle, os bindings legados (<c>MercadoPago:*</c> e <c>MP_*</c>) continuam valendo;
/// - no setup (sem bundle), Pix permanece no simulador em desenvolvimento e não
///   habilita provedor live em produção.
///
/// Todas as credenciais abaixo são sintéticas e existem apenas neste teste.
/// </summary>
public sealed class MercadoPagoCredentialsJsonTests
{
    private const string AdminPhone = "11999999999";

    private const string BundleToken = "APP_USR_SYNTHETIC_BUNDLE_TOKEN_3_1";
    private const string BundleSecret = "whsec_SYNTHETIC_BUNDLE_SECRET_3_1";
    private const string LegacySectionToken = "APP_USR_SYNTHETIC_LEGACY_SECTION_TOKEN_3_1";
    private const string LegacySectionSecret = "whsec_SYNTHETIC_LEGACY_SECTION_SECRET_3_1";
    private const string LegacyEnvToken = "APP_USR_SYNTHETIC_LEGACY_ENV_TOKEN_3_1";
    private const string LegacyEnvSecret = "whsec_SYNTHETIC_LEGACY_ENV_SECRET_3_1";

    [Fact]
    public void Bundle_takes_precedence_over_section_and_legacy_environment_values()
    {
        var config = Configuration(
            ("MercadoPago:CredentialsJson", BundleJson()),
            ("MercadoPago:AccessToken", LegacySectionToken),
            ("MercadoPago:WebhookSecret", LegacySectionSecret),
            ("MP_ACCESS_TOKEN", LegacyEnvToken),
            ("MP_WEBHOOK_SECRET", LegacyEnvSecret));

        var options = MercadoPagoOptions.Resolve(config, HostEnvironment(Environments.Production));

        Assert.Equal(BundleToken, options.AccessToken);
        Assert.Equal(BundleSecret, options.WebhookSecret);
        Assert.True(options.HasAccessToken);
        Assert.True(options.HasWebhookSecret);
        Assert.False(options.ShouldUseSimulator);
        Assert.Equal("Live", options.EffectiveMode);
    }

    [Theory]
    [InlineData("""{"accessToken":"SYNTHETIC_MARKER_INVALID_JSON","webhookSecret":}""", "SYNTHETIC_MARKER_INVALID_JSON")]
    [InlineData("\"SYNTHETIC_MARKER_ROOT_STRING\"", "SYNTHETIC_MARKER_ROOT_STRING")]
    [InlineData("""["SYNTHETIC_MARKER_ROOT_ARRAY"]""", "SYNTHETIC_MARKER_ROOT_ARRAY")]
    [InlineData("""{"accessToken":"SYNTHETIC_MARKER_WRONG_WEBHOOK_TYPE","webhookSecret":true}""", "SYNTHETIC_MARKER_WRONG_WEBHOOK_TYPE")]
    [InlineData("null", null)]
    [InlineData("[]", null)]
    public void Invalid_bundle_aborts_infrastructure_startup_without_echoing_the_value(
        string credentialsJson, string? marker)
    {
        var ex = Assert.Throws<InvalidOperationException>(() =>
            BuildInfrastructure(("MercadoPago:CredentialsJson", credentialsJson)));

        var diagnostic = ex.ToString();
        Assert.Contains("MercadoPago", diagnostic, StringComparison.Ordinal);
        Assert.Contains("CredentialsJson", diagnostic, StringComparison.Ordinal);
        if (marker is not null)
            Assert.DoesNotContain(marker, diagnostic, StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("""{"accessToken":"SYNTHETIC_MARKER_MISSING_SECRET"}""", "webhookSecret", "SYNTHETIC_MARKER_MISSING_SECRET")]
    [InlineData("""{"webhookSecret":"SYNTHETIC_MARKER_MISSING_TOKEN"}""", "accessToken", "SYNTHETIC_MARKER_MISSING_TOKEN")]
    [InlineData("""{"accessToken":"   ","webhookSecret":"SYNTHETIC_MARKER_BLANK_TOKEN"}""", "accessToken", "SYNTHETIC_MARKER_BLANK_TOKEN")]
    [InlineData("""{"accessToken":"SYNTHETIC_MARKER_BLANK_SECRET","webhookSecret":""}""", "webhookSecret", "SYNTHETIC_MARKER_BLANK_SECRET")]
    public void Incomplete_bundle_aborts_startup_instead_of_falling_back_to_legacy_and_without_echoing_values(
        string credentialsJson, string missingField, string marker)
    {
        var ex = Assert.Throws<InvalidOperationException>(() =>
            BuildInfrastructure(
                ("MercadoPago:CredentialsJson", credentialsJson),
                ("MercadoPago:AccessToken", LegacySectionToken),
                ("MercadoPago:WebhookSecret", LegacySectionSecret),
                ("MP_ACCESS_TOKEN", LegacyEnvToken),
                ("MP_WEBHOOK_SECRET", LegacyEnvSecret)));

        var diagnostic = ex.ToString();
        Assert.Contains("MercadoPago", diagnostic, StringComparison.Ordinal);
        Assert.Contains("CredentialsJson", diagnostic, StringComparison.Ordinal);
        Assert.Contains(missingField, diagnostic, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain(marker, diagnostic, StringComparison.Ordinal);
        Assert.DoesNotContain(LegacySectionToken, diagnostic, StringComparison.Ordinal);
        Assert.DoesNotContain(LegacySectionSecret, diagnostic, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Invalid_bundle_prevents_the_application_host_from_starting_without_echoing_the_value()
    {
        const string marker = "SYNTHETIC_MARKER_HOST_STARTUP";
        var databasePath = TempDatabasePath();
        try
        {
            await using var factory = CreateFactory(
                databasePath,
                new Dictionary<string, string>
                {
                    ["MercadoPago:CredentialsJson"] =
                        $$"""{"accessToken":"{{marker}}","webhookSecret":}"""
                },
                useStubProvider: false);

            var ex = Assert.ThrowsAny<Exception>(() =>
            {
                using var client = factory.CreateClient();
            });

            var diagnostic = ex.ToString();
            Assert.Contains("CredentialsJson", diagnostic, StringComparison.Ordinal);
            Assert.DoesNotContain(marker, diagnostic, StringComparison.Ordinal);
        }
        finally
        {
            DeleteDatabase(databasePath);
        }
    }

    [Theory]
    [InlineData("MercadoPago:AccessToken", "MercadoPago:WebhookSecret", LegacySectionToken, LegacySectionSecret)]
    [InlineData("MP_ACCESS_TOKEN", "MP_WEBHOOK_SECRET", LegacyEnvToken, LegacyEnvSecret)]
    public void Legacy_configuration_is_preserved_when_bundle_is_absent(
        string tokenKey, string secretKey, string token, string secret)
    {
        var config = Configuration((tokenKey, token), (secretKey, secret));

        var options = MercadoPagoOptions.Resolve(config, HostEnvironment(Environments.Development));

        Assert.Equal(token, options.AccessToken);
        Assert.Equal(secret, options.WebhookSecret);
    }

    [Fact]
    public void Blank_bundle_is_treated_as_absent_and_legacy_values_are_preserved()
    {
        var config = Configuration(
            ("MercadoPago:CredentialsJson", "  \n\t "),
            ("MercadoPago:AccessToken", LegacySectionToken),
            ("MercadoPago:WebhookSecret", LegacySectionSecret));

        var options = MercadoPagoOptions.Resolve(config, HostEnvironment(Environments.Development));

        Assert.Equal(LegacySectionToken, options.AccessToken);
        Assert.Equal(LegacySectionSecret, options.WebhookSecret);
    }

    [Fact]
    public void Legacy_section_values_take_precedence_over_MP_environment_aliases_when_bundle_is_absent()
    {
        var config = Configuration(
            ("MercadoPago:AccessToken", LegacySectionToken),
            ("MercadoPago:WebhookSecret", LegacySectionSecret),
            ("MP_ACCESS_TOKEN", LegacyEnvToken),
            ("MP_WEBHOOK_SECRET", LegacyEnvSecret));

        var options = MercadoPagoOptions.Resolve(config, HostEnvironment(Environments.Development));

        Assert.Equal(LegacySectionToken, options.AccessToken);
        Assert.Equal(LegacySectionSecret, options.WebhookSecret);
    }

    [Fact]
    public async Task Signed_webhook_uses_the_secret_from_the_bundle_and_rejects_the_legacy_secret()
    {
        var databasePath = TempDatabasePath();
        try
        {
            await using var factory = CreateFactory(
                databasePath,
                new Dictionary<string, string>
                {
                    ["MercadoPago:CredentialsJson"] = BundleJson(),
                    ["MercadoPago:WebhookSecret"] = LegacySectionSecret,
                    ["MP_WEBHOOK_SECRET"] = LegacyEnvSecret,
                    // Se o stub não for aplicado, a chamada falha em loopback e não alcança o provedor real.
                    ["MercadoPago:ApiBaseUrl"] = "http://127.0.0.1:1"
                },
                useStubProvider: true);
            using var client = factory.CreateClient();

            var options = factory.Services.GetRequiredService<MercadoPagoOptions>();
            Assert.Equal(BundleToken, options.AccessToken);
            Assert.Equal(BundleSecret, options.WebhookSecret);

            Assert.Equal(HttpStatusCode.OK,
                await SendWebhookAsync(client, "mp-bundle-signed-ok", BundleSecret));
            Assert.Equal(HttpStatusCode.Unauthorized,
                await SendWebhookAsync(client, "mp-bundle-legacy-secret", LegacySectionSecret));
            Assert.Equal(HttpStatusCode.Unauthorized,
                await SendWebhookAsync(client, "mp-bundle-legacy-env-secret", LegacyEnvSecret));
        }
        finally
        {
            DeleteDatabase(databasePath);
        }
    }

    [Fact]
    public async Task Signed_webhook_keeps_accepting_the_legacy_secret_when_bundle_is_absent()
    {
        var databasePath = TempDatabasePath();
        try
        {
            await using var factory = CreateFactory(
                databasePath,
                new Dictionary<string, string>
                {
                    ["MercadoPago:AccessToken"] = LegacySectionToken,
                    ["MercadoPago:WebhookSecret"] = LegacySectionSecret,
                    // Se o stub não for aplicado, a chamada falha em loopback e não alcança o provedor real.
                    ["MercadoPago:ApiBaseUrl"] = "http://127.0.0.1:1"
                },
                useStubProvider: true);
            using var client = factory.CreateClient();

            var options = factory.Services.GetRequiredService<MercadoPagoOptions>();
            Assert.Equal(LegacySectionToken, options.AccessToken);
            Assert.Equal(LegacySectionSecret, options.WebhookSecret);

            Assert.Equal(HttpStatusCode.OK,
                await SendWebhookAsync(client, "mp-legacy-signed-ok", LegacySectionSecret));
            Assert.Equal(HttpStatusCode.Unauthorized,
                await SendWebhookAsync(client, "mp-legacy-wrong-secret", BundleSecret));
        }
        finally
        {
            DeleteDatabase(databasePath);
        }
    }

    [Fact]
    public async Task Setup_mode_without_bundle_keeps_pix_on_the_simulator_and_does_not_enable_live_provider()
    {
        var databasePath = TempDatabasePath();
        try
        {
            await using var factory = CreateFactory(
                databasePath,
                new Dictionary<string, string>(),
                useStubProvider: false);
            using var client = factory.CreateClient();

            var configuration = factory.Services.GetRequiredService<IConfiguration>();
            Assert.False(string.IsNullOrWhiteSpace(configuration["Seed:AdminSetupCode"]));
            Assert.True(string.IsNullOrWhiteSpace(configuration["MercadoPago:CredentialsJson"]));

            var options = factory.Services.GetRequiredService<MercadoPagoOptions>();
            Assert.False(options.HasAccessToken);
            Assert.False(options.HasWebhookSecret);
            Assert.True(options.ShouldUseSimulator);
            Assert.Equal("Simulator", options.EffectiveMode);

            using var scope = factory.Services.CreateScope();
            var gateway = scope.ServiceProvider.GetRequiredService<IMercadoPagoClient>();
            Assert.True(gateway.IsSimulated);
            Assert.IsType<SimulatedMercadoPagoClient>(gateway);
        }
        finally
        {
            DeleteDatabase(databasePath);
        }
    }

    [Fact]
    public void Setup_mode_in_production_without_bundle_stays_unconfigured_instead_of_going_live()
    {
        var config = Configuration(("Seed:AdminSetupCode", "synthetic-setup-code-3-1"));

        var options = MercadoPagoOptions.Resolve(config, HostEnvironment(Environments.Production));

        Assert.False(options.HasAccessToken);
        Assert.False(options.HasWebhookSecret);
        Assert.False(options.ShouldUseSimulator);
        Assert.Equal("Unconfigured", options.EffectiveMode);
    }

    private static string BundleJson(string accessToken = BundleToken, string webhookSecret = BundleSecret)
        => $$"""{"accessToken":"{{accessToken}}","webhookSecret":"{{webhookSecret}}"}""";

    private static IConfiguration Configuration(params (string Key, string Value)[] settings)
    {
        var values = new Dictionary<string, string?>(StringComparer.Ordinal);
        foreach (var (key, value) in settings)
            values[key] = value;
        return new ConfigurationBuilder().AddInMemoryCollection(values).Build();
    }

    private static void BuildInfrastructure(params (string Key, string Value)[] settings)
    {
        var builder = Host.CreateApplicationBuilder(new HostApplicationBuilderSettings
        {
            EnvironmentName = Environments.Development
        });
        var values = new Dictionary<string, string?>
        {
            ["Database:UseSqlite"] = "true",
            ["ConnectionStrings:Default"] = "Data Source=:memory:"
        };
        foreach (var (key, value) in settings)
            values[key] = value;
        builder.Configuration.AddInMemoryCollection(values);
        builder.Services.AddInfrastructure(builder.Configuration, builder.Environment);
    }

    private static WebApplicationFactory<Program> CreateFactory(
        string databasePath,
        IReadOnlyDictionary<string, string> settings,
        bool useStubProvider)
        => new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
        {
            builder.UseSetting("Database:UseSqlite", "true");
            builder.UseSetting("ConnectionStrings:Default", $"Data Source={databasePath};Pooling=False");
            builder.UseSetting("Seed:AdminPhone", AdminPhone);
            builder.UseSetting("RegistrationSchedule:WorkerEnabled", "false");
            builder.UseSetting("WebPush:Mode", "Simulator");
            foreach (var (key, value) in settings)
                builder.UseSetting(key, value);

            if (useStubProvider)
            {
                builder.ConfigureTestServices(services =>
                    services.Replace(ServiceDescriptor.Scoped<IMercadoPagoClient>(
                        _ => new StubMercadoPagoClient())));
            }
        });

    private static async Task<HttpStatusCode> SendWebhookAsync(HttpClient client, string dataId, string webhookSecret)
    {
        const string ts = "1732600123";
        var requestId = $"req-{dataId}";
        var manifest = MercadoPagoSignatureValidator.BuildManifest(dataId, requestId, ts);
        var signature = MercadoPagoSignatureValidator.ComputeHmacSha256Hex(manifest, webhookSecret);

        using var request = new HttpRequestMessage(
            HttpMethod.Post,
            $"/api/webhooks/mercadopago?type=payment&data.id={Uri.EscapeDataString(dataId)}")
        {
            Content = JsonContent.Create(new { type = "payment", data = new { id = dataId } })
        };
        request.Headers.Add("x-signature", $"ts={ts},v1={signature}");
        request.Headers.Add("x-request-id", requestId);

        using var response = await client.SendAsync(request);
        return response.StatusCode;
    }

    private static string TempDatabasePath()
        => Path.Combine(Path.GetTempPath(), $"mp-credentials-{Guid.NewGuid():N}.db");

    private static void DeleteDatabase(string databasePath)
    {
        Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
        if (File.Exists(databasePath))
            File.Delete(databasePath);
    }

    private static FakeHostEnvironment HostEnvironment(string environmentName)
        => new() { EnvironmentName = environmentName };

    private sealed class FakeHostEnvironment : IHostEnvironment
    {
        public string EnvironmentName { get; set; } = Environments.Development;
        public string ApplicationName { get; set; } = "FutebolAtemporal.Api.Tests";
        public string ContentRootPath { get; set; } = AppContext.BaseDirectory;
        public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
    }

    /// <summary>Evita qualquer chamada real ao provedor durante a verificação da assinatura do webhook.</summary>
    private sealed class StubMercadoPagoClient : IMercadoPagoClient
    {
        public string Mode => "Test";
        public bool IsConfigured => true;
        public bool IsSimulated => false;

        public Task<MpPixPaymentResult> CreatePixPaymentAsync(
            MpCreatePixPaymentRequest request, CancellationToken ct = default)
            => throw new NotSupportedException("O teste de webhook não cria cobranças.");

        public Task<MpPixPaymentStatus> GetPaymentAsync(string mpPaymentId, CancellationToken ct = default)
            => Task.FromResult(new MpPixPaymentStatus(mpPaymentId, "pending", null, null, null, null));
    }
}
