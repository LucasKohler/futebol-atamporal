using System.Reflection;
using FutebolAtemporal.Infrastructure;
using FutebolAtemporal.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace FutebolAtemporal.Api.Tests;

public class DatabaseProviderMigrationTests
{
    [Theory]
    [InlineData(true, typeof(AppDbContext), "_InitialCreate", "_PostgreSqlBaseline")]
    [InlineData(false, typeof(PostgresAppDbContext), "_PostgreSqlBaseline", "_InitialCreate")]
    public void Each_provider_uses_its_own_migrations_and_current_snapshot(
        bool useSqlite, Type expectedContext, string expectedBaseline, string otherBaseline)
    {
        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Database:UseSqlite"] = useSqlite ? "true" : "false"
            })
            .Build();

        var services = new ServiceCollection();
        services.AddInfrastructure(configuration);
        using var provider = services.BuildServiceProvider();
        using var scope = provider.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        Assert.IsType(expectedContext, db);
        Assert.Equal(useSqlite, db.Database.IsSqlite());
        Assert.Equal(!useSqlite, db.Database.IsNpgsql());
        var migrations = db.Database.GetMigrations().ToArray();
        Assert.EndsWith(expectedBaseline, migrations[0], StringComparison.Ordinal);
        Assert.EndsWith("20261220000000_PlayerRolesAndGoalkeeperLimits", migrations[^1], StringComparison.Ordinal);
        Assert.Contains(migrations, id => id.EndsWith("20261219150000_ParametrizedTeamColors", StringComparison.Ordinal));
        Assert.Contains(migrations, id => id.EndsWith("20261219170000_AllowMultiplePlayerAwards", StringComparison.Ordinal));
        Assert.Contains(migrations, id => id.EndsWith("20261207100000_RegistrationScheduleSyncState", StringComparison.Ordinal));
        var queue = Array.FindIndex(migrations, id => id.EndsWith("_MatchRegistrationWindows", StringComparison.Ordinal));
        var pwa = Array.FindIndex(migrations, id => id.EndsWith(useSqlite ? "_UserSessions" : "_PwaNotificationsAndUserSessions", StringComparison.Ordinal));
        Assert.True(queue >= 0 && pwa >= 0);
        Assert.True(useSqlite ? pwa < queue : queue < pwa);
        Assert.DoesNotContain(migrations, id => id.EndsWith(otherBaseline, StringComparison.Ordinal));
        Assert.False(db.Database.HasPendingModelChanges());
    }

    [Theory]
    [InlineData(typeof(FutebolAtemporal.Infrastructure.Persistence.Migrations.AllowMultiplePlayerAwards))]
    [InlineData(typeof(FutebolAtemporal.Infrastructure.Persistence.PostgresMigrations.AllowMultiplePlayerAwards))]
    public void Allow_multiple_player_awards_is_forward_only(Type migrationType)
    {
        var migration = (Migration)Activator.CreateInstance(migrationType)!;
        var down = migrationType.GetMethod("Down", BindingFlags.Instance | BindingFlags.NonPublic)!;

        var error = Assert.Throws<TargetInvocationException>(() => down.Invoke(migration, [new MigrationBuilder("Microsoft.EntityFrameworkCore.Sqlite")]));
        var unsupported = Assert.IsType<NotSupportedException>(error.InnerException);
        Assert.Contains("forward-only", unsupported.Message, StringComparison.Ordinal);
    }
}
