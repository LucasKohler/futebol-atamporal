using FutebolAtemporal.Infrastructure;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Options;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;

namespace FutebolAtemporal.Api.Tests;

public sealed class ProductionHardeningTests
{
    [Fact]
    public void CookieOptions_InProduction_UsesSecureAlwaysAndConfiguredSameSite()
    {
        var builder = Host.CreateApplicationBuilder(new HostApplicationBuilderSettings
        {
            EnvironmentName = Environments.Production
        });
        builder.Configuration.AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["Database:UseSqlite"] = "true",
            ["ConnectionStrings:Default"] = "Data Source=:memory:",
            ["Auth:CookieSameSite"] = "None",
            ["DataProtection:CertificateBase64"] = TestCertificateBase64()
        });
        builder.Services.AddInfrastructure(builder.Configuration, builder.Environment);

        using var host = builder.Build();
        var options = host.Services
            .GetRequiredService<IOptionsMonitor<CookieAuthenticationOptions>>()
            .Get(IdentityConstants.ApplicationScheme);

        Assert.Equal(CookieSecurePolicy.Always, options.Cookie.SecurePolicy);
        Assert.Equal(SameSiteMode.None, options.Cookie.SameSite);
    }

    [Fact]
    public async Task InitializeDatabaseAsync_InProductionWithoutSeedAdminPhone_ThrowsInvalidOperationException()
    {
        var builder = Host.CreateApplicationBuilder(new HostApplicationBuilderSettings
        {
            EnvironmentName = Environments.Production
        });
        builder.Configuration.AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["Database:UseSqlite"] = "true",
            ["ConnectionStrings:Default"] = "Data Source=prod-hardening-test.db",
            ["Seed:AdminPhone"] = "",
            ["DataProtection:CertificateBase64"] = TestCertificateBase64()
        });
        builder.Services.AddInfrastructure(builder.Configuration, builder.Environment);

        using var host = builder.Build();
        try
        {
            var ex = await Assert.ThrowsAsync<InvalidOperationException>(() => host.InitializeDatabaseAsync());
            Assert.Contains("Seed:AdminPhone", ex.Message);
            Assert.False(File.Exists("prod-hardening-test.db"));
        }
        finally
        {
            Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
            if (File.Exists("prod-hardening-test.db"))
            {
                File.Delete("prod-hardening-test.db");
            }
        }
    }

    [Fact]
    public async Task ProductionStartup_DefaultsInitializeOnStartupToFalse_AndExposesLightHealthAndReady()
    {
        await using var factory = new WebApplicationFactory<Program>().WithWebHostBuilder(web =>
        {
            web.UseEnvironment(Environments.Production);
            web.ConfigureAppConfiguration((_, cfg) =>
            {
                cfg.AddInMemoryCollection(new Dictionary<string, string?>
                {
                    ["Database:UseSqlite"] = "true",
                    ["ConnectionStrings:Default"] = "Data Source=:memory:",
                    ["Seed:AdminPhone"] = ""
                });
            });
            web.UseSetting("DataProtection:CertificateBase64", TestCertificateBase64());
        });

        using var client = factory.CreateClient();
        var health = await client.GetAsync("/health");
        health.EnsureSuccessStatusCode();
        var healthBody = await health.Content.ReadAsStringAsync();
        Assert.Contains("ok", healthBody);

        var ready = await client.GetAsync("/health/ready");
        Assert.Equal(System.Net.HttpStatusCode.ServiceUnavailable, ready.StatusCode);
        var readyBody = await ready.Content.ReadAsStringAsync();
        Assert.Equal("Unhealthy", readyBody);
    }

    [Fact]
    public void AddInfrastructure_InProductionWithoutDataProtectionCertificate_FailsWithoutEchoingSecrets()
    {
        var builder = Host.CreateApplicationBuilder(new HostApplicationBuilderSettings
        {
            EnvironmentName = Environments.Production
        });
        const string secretMarker = "DO_NOT_ECHO_TEST_SECRET";
        builder.Configuration.AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["Database:UseSqlite"] = "true",
            ["ConnectionStrings:Default"] = "Data Source=:memory:",
            ["DataProtection:CertificatePassword"] = secretMarker
        });

        var ex = Assert.Throws<InvalidOperationException>(() =>
            builder.Services.AddInfrastructure(builder.Configuration, builder.Environment));

        Assert.Contains("DataProtection:CertificateBase64", ex.Message);
        Assert.DoesNotContain(secretMarker, ex.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void AddInfrastructure_InProductionWithInvalidCertificate_FailsWithoutEchoingCertificateValue()
    {
        const string certificateMarker = "PRIVATE_CERTIFICATE_VALUE";
        var builder = Host.CreateApplicationBuilder(new HostApplicationBuilderSettings
        {
            EnvironmentName = Environments.Production
        });
        builder.Configuration.AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["Database:UseSqlite"] = "true",
            ["ConnectionStrings:Default"] = "Data Source=:memory:",
            ["DataProtection:CertificateBase64"] = certificateMarker
        });

        var ex = Assert.Throws<InvalidOperationException>(() =>
            builder.Services.AddInfrastructure(builder.Configuration, builder.Environment));

        Assert.Contains("DataProtection:CertificateBase64", ex.Message);
        Assert.DoesNotContain(certificateMarker, ex.Message, StringComparison.Ordinal);
    }

    private static string TestCertificateBase64()
    {
        using var rsa = RSA.Create(2048);
        var request = new CertificateRequest("CN=Futebol Atemporal test", rsa, HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1);
        using var certificate = request.CreateSelfSigned(DateTimeOffset.UtcNow.AddDays(-1), DateTimeOffset.UtcNow.AddDays(30));
        return Convert.ToBase64String(certificate.Export(X509ContentType.Pfx));
    }
}
