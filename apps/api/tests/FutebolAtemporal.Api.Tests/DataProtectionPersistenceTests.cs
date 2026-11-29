using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using FutebolAtemporal.Infrastructure.Persistence;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.DataProtection.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Configuration;
using FutebolAtemporal.Infrastructure;

namespace FutebolAtemporal.Api.Tests;

public sealed class DataProtectionPersistenceTests
{
    [Fact]
    public async Task SharedDatabase_AllowsSecondInstanceAndRecreatedInstanceToUnprotectPersistedPayload()
    {
        var databasePath = Path.Combine(Path.GetTempPath(), $"fa-dp-{Guid.NewGuid():N}.db");
        var connectionString = $"Data Source={databasePath}";
        using var certificate = CreateCertificate("Futebol Atemporal integration test");
        const string purpose = "fa-auth-cookie-test";
        const string clearText = "shared-cookie-ticket-payload";
        string protectedText;
        int initialKeyCount;

        try
        {
            using (var instanceA = CreateProductionHost(connectionString, certificate))
            {
                using var scope = instanceA.Services.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                await db.Database.EnsureCreatedAsync();
                protectedText = instanceA.Services.GetRequiredService<IDataProtectionProvider>()
                    .CreateProtector(purpose).Protect(clearText);
                initialKeyCount = await db.DataProtectionKeys.CountAsync();
                Assert.True(initialKeyCount > 0);
                var xml = (await db.DataProtectionKeys.Select(key => key.Xml).SingleAsync());
                Assert.Contains("<encryptedSecret", xml, StringComparison.OrdinalIgnoreCase);
                Assert.DoesNotContain("<masterKey", xml, StringComparison.OrdinalIgnoreCase);
            }

            using (var instanceB = CreateProductionHost(connectionString, certificate))
            {
                var value = instanceB.Services.GetRequiredService<IDataProtectionProvider>()
                    .CreateProtector(purpose).Unprotect(protectedText);
                Assert.Equal(clearText, value);
                using var scope = instanceB.Services.CreateScope();
                Assert.Equal(initialKeyCount, await scope.ServiceProvider.GetRequiredService<AppDbContext>().DataProtectionKeys.CountAsync());
            }

            // A recreated service provider models process/container restart against the same Neon-compatible database.
            using (var restartedInstance = CreateProductionHost(connectionString, certificate))
            {
                var value = restartedInstance.Services.GetRequiredService<IDataProtectionProvider>()
                    .CreateProtector(purpose).Unprotect(protectedText);
                Assert.Equal(clearText, value);
                using var scope = restartedInstance.Services.CreateScope();
                Assert.Equal(initialKeyCount, await scope.ServiceProvider.GetRequiredService<AppDbContext>().DataProtectionKeys.CountAsync());
            }
        }
        finally
        {
            Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
            if (File.Exists(databasePath)) File.Delete(databasePath);
        }
    }

    [Fact]
    public async Task CertificateRotation_ActiveAndPreviousCertificatesCanReadExistingKeyRing()
    {
        var databasePath = Path.Combine(Path.GetTempPath(), $"fa-dp-rotate-{Guid.NewGuid():N}.db");
        var connectionString = $"Data Source={databasePath}";
        using var oldCertificate = CreateCertificate("Futebol Atemporal old certificate");
        using var newCertificate = CreateCertificate("Futebol Atemporal current certificate");
        const string purpose = "fa-auth-cookie-rotation-test";
        const string clearText = "cookie-protected-before-rotation";

        try
        {
            string protectedText;
            using (var oldInstance = CreateProductionHost(connectionString, oldCertificate))
            {
                using var scope = oldInstance.Services.CreateScope();
                await scope.ServiceProvider.GetRequiredService<AppDbContext>().Database.EnsureCreatedAsync();
                protectedText = oldInstance.Services.GetRequiredService<IDataProtectionProvider>().CreateProtector(purpose).Protect(clearText);
            }

            using var rotatedInstance = CreateProductionHost(connectionString, newCertificate, oldCertificate);
            Assert.Equal(clearText, rotatedInstance.Services.GetRequiredService<IDataProtectionProvider>()
                .CreateProtector(purpose).Unprotect(protectedText));
        }
        finally
        {
            Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
            if (File.Exists(databasePath)) File.Delete(databasePath);
        }
    }

    private static IHost CreateProductionHost(string connectionString, X509Certificate2 active, params X509Certificate2[] previous)
    {
        var builder = Host.CreateApplicationBuilder(new HostApplicationBuilderSettings
        {
            EnvironmentName = Environments.Production
        });
        var settings = new Dictionary<string, string?>
        {
            ["Database:UseSqlite"] = "true",
            ["ConnectionStrings:Default"] = connectionString,
            ["DataProtection:CertificateBase64"] = Convert.ToBase64String(active.Export(X509ContentType.Pfx))
        };
        for (var i = 0; i < previous.Length; i++)
            settings[$"DataProtection:PreviousCertificates:{i}:CertificateBase64"] = Convert.ToBase64String(previous[i].Export(X509ContentType.Pfx));
        builder.Configuration.AddInMemoryCollection(settings);
        builder.Services.AddInfrastructure(builder.Configuration, builder.Environment);
        return builder.Build();
    }

    private static X509Certificate2 CreateCertificate(string subject)
    {
        using var rsa = RSA.Create(2048);
        var request = new CertificateRequest($"CN={subject}", rsa, HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1);
        return request.CreateSelfSigned(DateTimeOffset.UtcNow.AddDays(-1), DateTimeOffset.UtcNow.AddDays(30));
    }
}
