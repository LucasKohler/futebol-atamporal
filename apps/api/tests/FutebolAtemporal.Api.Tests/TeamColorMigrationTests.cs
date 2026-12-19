using FutebolAtemporal.Domain.Entities;
using FutebolAtemporal.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace FutebolAtemporal.Api.Tests;

/// <summary>team-colors: o time "Vermelho" vira "Laranja" no histórico, sem tocar nos outros nomes.</summary>
public class TeamColorMigrationTests
{
    private const string PreviousMigration = "20261128123402_AddDataProtectionKeys";
    private const string LatestExistingMigration = "20261207100000_RegistrationScheduleSyncState";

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

    [Fact]
    public async Task Parametrized_team_colors_migration_is_additive_and_idempotent()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseSqlite($"Data Source=teamcolor-param-{Guid.NewGuid():N}.db")
            .Options;
        var drawId = Guid.NewGuid();
        var historical = new (Guid Id, string Name, int Order)[]
        {
            (Guid.NewGuid(), "Preto", 0),
            (Guid.NewGuid(), "Laranja", 1),
            (Guid.NewGuid(), "Verde", 2),
            (Guid.NewGuid(), "Vermelho", 3),
            (Guid.NewGuid(), "Time A", 4)
        };
        var historicalIds = historical.Select(h => h.Id).ToList();

        await using (var db = new AppDbContext(options))
        {
            await db.GetService<IMigrator>().MigrateAsync(LatestExistingMigration);
            await db.Database.OpenConnectionAsync();
            await db.Database.ExecuteSqlRawAsync("PRAGMA foreign_keys = OFF;");
            foreach (var (id, name, order) in historical)
                await db.Database.ExecuteSqlRawAsync(
                    "INSERT INTO MatchTeams (Id, TeamDrawId, Name, SortOrder) VALUES ({0}, {1}, {2}, {3})",
                    id, drawId, name, order);
            await db.Database.CloseConnectionAsync();
        }

        var newTeams = new (Guid Id, string Name, string? Color, int Order)[]
        {
            (Guid.NewGuid(), "Time 1", null, 5),
            (Guid.NewGuid(), "Time 2", "Vermelho", 6),
            (Guid.NewGuid(), "Time 3", "Preto", 7)
        };
        var newIds = newTeams.Select(t => t.Id).ToList();

        await using (var db = new AppDbContext(options))
        {
            await db.Database.MigrateAsync();
            await db.Database.MigrateAsync();
            Assert.Empty(await db.Database.GetPendingMigrationsAsync());

            var stored = await db.MatchTeams.AsNoTracking()
                .Where(t => historicalIds.Contains(t.Id))
                .ToDictionaryAsync(t => t.Id);
            Assert.Equal(historical.Length, stored.Count);
            foreach (var (id, name, order) in historical)
            {
                Assert.Equal(name, stored[id].Name);
                Assert.Equal(order, stored[id].SortOrder);
                Assert.Equal(drawId, stored[id].TeamDrawId);
                Assert.Null(stored[id].Color);
            }

            await db.Database.OpenConnectionAsync();
            try
            {
                await db.Database.ExecuteSqlRawAsync("PRAGMA foreign_keys = OFF;");
                foreach (var (id, name, color, order) in newTeams)
                    await db.MatchTeams.AddAsync(new MatchTeam
                    {
                        Id = id,
                        TeamDrawId = drawId,
                        Name = name,
                        Color = color,
                        SortOrder = order
                    });
                await db.SaveChangesAsync();
            }
            finally
            {
                await db.Database.CloseConnectionAsync();
            }

            db.ChangeTracker.Clear();
            var persisted = await db.MatchTeams.AsNoTracking()
                .Where(t => newIds.Contains(t.Id))
                .ToDictionaryAsync(t => t.Id);
            Assert.Equal(newTeams.Length, persisted.Count);
            foreach (var (id, name, color, _) in newTeams)
            {
                Assert.Equal(name, persisted[id].Name);
                Assert.Equal(color, persisted[id].Color);
            }

            Assert.Equal(historical.Length + newTeams.Length, await db.MatchTeams.AsNoTracking().CountAsync());
        }
    }

    [Fact]
    public void MatchTeam_color_is_nullable_with_max_length_30()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseSqlite("Data Source=:memory:")
            .Options;
        using var db = new AppDbContext(options);

        var property = db.Model.FindEntityType(typeof(MatchTeam))!.FindProperty(nameof(MatchTeam.Color));

        Assert.NotNull(property);
        Assert.True(property.IsNullable);
        Assert.Equal(30, property.GetMaxLength());
    }
}
