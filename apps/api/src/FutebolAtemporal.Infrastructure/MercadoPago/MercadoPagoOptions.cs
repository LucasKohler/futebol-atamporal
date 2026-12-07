using System.Text.Json;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Hosting;

namespace FutebolAtemporal.Infrastructure.MercadoPago;

public sealed class MercadoPagoOptions
{
    public const string SectionName = "MercadoPago";

    private const string CredentialsJsonKey = $"{SectionName}:CredentialsJson";
    private const string BundleAccessTokenField = "accessToken";
    private const string BundleWebhookSecretField = "webhookSecret";

    public string? AccessToken { get; set; }
    public string? WebhookSecret { get; set; }
    public string ApiBaseUrl { get; set; } = "https://api.mercadopago.com";
    public string? NotificationUrl { get; set; }
    public bool? UseSandboxSimulator { get; set; }
    public int DefaultExpirationMinutes { get; set; } = 60;

    /// <summary>
    /// Resolve a configuração do Mercado Pago. Um <c>MercadoPago__CredentialsJson</c>
    /// presente é a fonte autoritativa das duas credenciais: os campos
    /// <c>accessToken</c> e <c>webhookSecret</c> são obrigatórios e o JSON malformado,
    /// incompleto ou fora do schema impede a inicialização, sem ecoar o valor.
    /// Sem bundle, os bindings legados (<c>MercadoPago:*</c> e <c>MP_*</c>) seguem valendo.
    /// </summary>
    public static MercadoPagoOptions Resolve(IConfiguration config, IHostEnvironment? env)
    {
        var opts = new MercadoPagoOptions();
        config.GetSection(SectionName).Bind(opts);

        var credentialsJson = config[CredentialsJsonKey];
        if (string.IsNullOrWhiteSpace(credentialsJson))
        {
            if (string.IsNullOrWhiteSpace(opts.AccessToken))
                opts.AccessToken = FirstNonEmpty(config["MP_ACCESS_TOKEN"], Environment.GetEnvironmentVariable("MP_ACCESS_TOKEN"));

            if (string.IsNullOrWhiteSpace(opts.WebhookSecret))
                opts.WebhookSecret = FirstNonEmpty(config["MP_WEBHOOK_SECRET"], Environment.GetEnvironmentVariable("MP_WEBHOOK_SECRET"));
        }
        else
        {
            ApplyCredentialsBundle(opts, credentialsJson);
        }

        if (string.IsNullOrWhiteSpace(opts.ApiBaseUrl))
            opts.ApiBaseUrl = "https://api.mercadopago.com";

        if (opts.UseSandboxSimulator is null)
        {
            var isProduction = env is not null && env.IsProduction();
            opts.UseSandboxSimulator = string.IsNullOrWhiteSpace(opts.AccessToken) && !isProduction;
        }

        return opts;
    }

    public bool ShouldUseSimulator => UseSandboxSimulator == true;
    public bool HasAccessToken => !string.IsNullOrWhiteSpace(AccessToken);
    public bool HasWebhookSecret => !string.IsNullOrWhiteSpace(WebhookSecret);

    public string EffectiveMode => ShouldUseSimulator
        ? "Simulator"
        : HasAccessToken ? "Live" : "Unconfigured";

    private static void ApplyCredentialsBundle(MercadoPagoOptions opts, string credentialsJson)
    {
        JsonDocument document;
        try
        {
            document = JsonDocument.Parse(credentialsJson);
        }
        catch (JsonException)
        {
            throw InvalidBundle("o valor não é um JSON válido.");
        }

        using (document)
        {
            var root = document.RootElement;
            if (root.ValueKind != JsonValueKind.Object)
                throw InvalidBundle("o JSON deve ser um objeto com os campos 'accessToken' e 'webhookSecret'.");

            string? accessToken = null;
            string? webhookSecret = null;
            foreach (var property in root.EnumerateObject())
            {
                switch (property.Name)
                {
                    case BundleAccessTokenField:
                        if (accessToken is not null)
                            throw InvalidBundle($"o campo '{BundleAccessTokenField}' aparece mais de uma vez.");
                        accessToken = ReadRequiredString(property);
                        break;
                    case BundleWebhookSecretField:
                        if (webhookSecret is not null)
                            throw InvalidBundle($"o campo '{BundleWebhookSecretField}' aparece mais de uma vez.");
                        webhookSecret = ReadRequiredString(property);
                        break;
                    default:
                        throw InvalidBundle(
                            $"o campo '{property.Name}' não é permitido; use apenas '{BundleAccessTokenField}' e '{BundleWebhookSecretField}'.");
                }
            }

            if (accessToken is null)
                throw InvalidBundle($"o campo obrigatório '{BundleAccessTokenField}' está ausente.");
            if (webhookSecret is null)
                throw InvalidBundle($"o campo obrigatório '{BundleWebhookSecretField}' está ausente.");

            opts.AccessToken = accessToken;
            opts.WebhookSecret = webhookSecret;
        }
    }

    private static string ReadRequiredString(JsonProperty property)
    {
        if (property.Value.ValueKind != JsonValueKind.String)
            throw InvalidBundle($"o campo '{property.Name}' deve ser uma string.");

        var value = property.Value.GetString();
        if (string.IsNullOrWhiteSpace(value))
            throw InvalidBundle($"o campo '{property.Name}' não pode ser vazio.");

        return value.Trim();
    }

    private static InvalidOperationException InvalidBundle(string reason)
        => new($"{CredentialsJsonKey} inválido: {reason} O conteúdo não é exibido por conter credenciais.");

    private static string? FirstNonEmpty(params string?[] values)
        => values.FirstOrDefault(v => !string.IsNullOrWhiteSpace(v))?.Trim();
}
