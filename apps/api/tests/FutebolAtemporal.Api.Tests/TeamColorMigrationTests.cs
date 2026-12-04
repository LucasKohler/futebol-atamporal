using FutebolAtemporal.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace FutebolAtemporal.Api.Tests;

/// <summary>team-colors: o time "Vermelho" vira "Laranja" no histórico, sem tocar nos outros nomes.</summary>
public class TeamColorMigrationTests
{
    private const string PreviousMigration = "20261128123402_AddDataProtectionKeys";

    [Fact]
    public async Task Upgrade_renames_red_teams_to_orange_and_keeps_other_names()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseSqlite($"Data Source=teamcolor-{Guid.NewGuid():N}.db")
            .Options;
        var drawId = Guid.NewGuid();
        var red = Guid.NewGuid();
        var black = Guid.NewGuid();
        var legacy = Guid.NewGuid();

        await using (var db = new AppDbContext(options))
        {
            await db.GetService<IMigrator>().MigrateAsync(PreviousMigration);
            await db.Database.OpenConnectionAsync();
            await db.Database.ExecuteSqlRawAsync("PRAGMA foreign_keys = OFF;");
            foreach (var (id, name, order) in new[] { (red, "Vermelho", 0), (black, "Preto", 1), (legacy, "Time A", 2) })
                await db.Database.ExecuteSqlRawAsync(
                    "INSERT INTO MatchTeams (Id, TeamDrawId, Name, SortOrder) VALUES ({0}, {1}, {2}, {3})",
                    id, drawId, name, order);
            await db.Database.CloseConnectionAsync();
        }

        await using (var db = new AppDbContext(options))
        {
            await db.Database.MigrateAsync();
            Assert.Empty(await db.Database.GetPendingMigrationsAsync());

            var names = await db.MatchTeams.AsNoTracking().ToDictionaryAsync(t => t.Id, t => t.Name);
            Assert.Equal("Laranja", names[red]);
            Assert.Equal("Preto", names[black]);
            Assert.Equal("Time A", names[legacy]);
            Assert.DoesNotContain("Vermelho", names.Values);
        }
    }
}
