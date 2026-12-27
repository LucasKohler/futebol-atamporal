using System.Security.Cryptography.X509Certificates;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.DataProtection.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using FutebolAtemporal.Infrastructure.Persistence;

namespace FutebolAtemporal.Infrastructure.Services;

internal static class DataProtectionConfiguration
{
    private const string CertificateBase64Key = "DataProtection:CertificateBase64";
    private const string CertificatePasswordKey = "DataProtection:CertificatePassword";
    private const string CertificateJsonKey = "DataProtection:CertificateJson";

    /// <summary>Certificado e senha num segredo só: ocupa uma das seis versões grátis do Secret Manager, não duas.</summary>
    [JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
    private sealed record CertificateBundle(
        [property: JsonPropertyName("certificateBase64")] string? CertificateBase64,
        [property: JsonPropertyName("password")] string? Password);

    public static void AddSharedDataProtection(
        IServiceCollection services,
        IConfiguration configuration,
        IHostEnvironment? environment,
        bool requireProductionCertificate)
    {
        var activeCertificate = LoadCertificateBundle(configuration)
            ?? LoadCertificate(configuration, CertificateBase64Key, CertificatePasswordKey, required: false);
        var previousCertificates = LoadPreviousCertificates(configuration);

        if (environment?.IsProduction() == true && requireProductionCertificate && activeCertificate is null)
            throw new InvalidOperationException("DataProtection:CertificateBase64 ou DataProtection:CertificateJson é obrigatório em Production.");

        if (environment?.IsProduction() == true && requireProductionCertificate && activeCertificate is not { HasPrivateKey: true })
            throw new InvalidOperationException("O certificado Data Protection de Production deve conter chave privada.");

        var dataProtection = services.AddDataProtection()
            .SetApplicationName("FutebolAtemporal")
            .PersistKeysToDbContext<AppDbContext>();

        if (activeCertificate is not null)
        {
            if (!activeCertificate.HasPrivateKey)
                throw new InvalidOperationException("O certificado Data Protection configurado deve conter chave privada.");
            if (activeCertificate.NotBefore.ToUniversalTime() > DateTime.UtcNow
                || activeCertificate.NotAfter.ToUniversalTime() <= DateTime.UtcNow)
                throw new InvalidOperationException("O certificado Data Protection ativo não está dentro do período de validade.");

            dataProtection.ProtectKeysWithCertificate(activeCertificate);
            dataProtection.UnprotectKeysWithAnyCertificate([activeCertificate, .. previousCertificates]);
        }
        else if (previousCertificates.Count > 0)
        {
            throw new InvalidOperationException("Certificados anteriores de Data Protection exigem um certificado ativo.");
        }
    }

    private static List<X509Certificate2> LoadPreviousCertificates(IConfiguration configuration)
    {
        var certificates = new List<X509Certificate2>();
        var section = configuration.GetSection("DataProtection:PreviousCertificates");
        foreach (var child in section.GetChildren().OrderBy(c => int.TryParse(c.Key, out var index) ? index : int.MaxValue))
        {
            var certificate = LoadCertificate(
                configuration,
                $"{child.Path}:CertificateBase64",
                $"{child.Path}:Password",
                required: true);
            if (certificate is not { HasPrivateKey: true })
                throw new InvalidOperationException("Certificados anteriores de Data Protection devem conter chave privada.");
            certificates.Add(certificate);
        }
        return certificates;
    }

    /// <summary>O bundle, quando presente, é a fonte autoritativa. O conteúdo nunca aparece na mensagem de erro.</summary>
    private static X509Certificate2? LoadCertificateBundle(IConfiguration configuration)
    {
        var json = configuration[CertificateJsonKey];
        if (string.IsNullOrWhiteSpace(json)) return null;

        CertificateBundle? bundle;
        try
        {
            bundle = JsonSerializer.Deserialize<CertificateBundle>(json);
        }
        catch (JsonException)
        {
            bundle = null;
        }

        if (string.IsNullOrWhiteSpace(bundle?.CertificateBase64) || bundle.Password is null)
            throw new InvalidOperationException(
                $"{CertificateJsonKey} inválido: use um objeto JSON só com 'certificateBase64' e 'password'.");
        return Decode(bundle.CertificateBase64, bundle.Password, CertificateJsonKey);
    }

    private static X509Certificate2? LoadCertificate(
        IConfiguration configuration,
        string certificateKey,
        string passwordKey,
        bool required)
    {
        var encoded = configuration[certificateKey];
        if (string.IsNullOrWhiteSpace(encoded))
        {
            if (required)
                throw new InvalidOperationException($"{certificateKey} é obrigatório para o certificado configurado.");
            return null;
        }

        return Decode(encoded, configuration[passwordKey], certificateKey);
    }

    private static X509Certificate2 Decode(string encoded, string? password, string sourceKey)
    {
        try
        {
            var bytes = Convert.FromBase64String(encoded);
            try
            {
                return X509CertificateLoader.LoadPkcs12(
                    bytes,
                    password,
                    X509KeyStorageFlags.EphemeralKeySet);
            }
            finally
            {
                CryptographicOperations.ZeroMemory(bytes);
            }
        }
        catch (Exception ex) when (ex is FormatException or CryptographicException or ArgumentException)
        {
            throw new InvalidOperationException($"Certificado configurado em {sourceKey} é inválido.");
        }
    }
}
