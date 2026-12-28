using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FutebolAtemporal.Domain.Entities;
using FutebolAtemporal.Domain.Enums;
using FutebolAtemporal.Infrastructure.Identity;
using FutebolAtemporal.Infrastructure.Persistence;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace FutebolAtemporal.Api.Tests;

/// <summary>primeiro-acesso-celular: conta pré-criada cria a senha só com o celular, uma única vez.</summary>
public class FirstAccessApiTests : IClassFixture<WebApplicationFactory<Program>>
{
    private const string AdminPhone = "11999999999";
    private readonly WebApplicationFactory<Program> _factory;

    public FirstAccessApiTests(WebApplicationFactory<Program> factory)
    {
        // Banco e limite de tentativas próprios de cada teste.
        _factory = factory.WithWebHostBuilder(builder =>
        {
            builder.UseSetting("Database:UseSqlite", "true");
            builder.UseSetting("ConnectionStrings:Default", $"Data Source=first-access-{Guid.NewGuid():N}.db");
            builder.UseSetting("Seed:AdminPhone", AdminPhone);
        });
    }

    private HttpClient NewClient() => _factory.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });

    private async Task<(HttpClient Client, Guid GroupId)> AdminAsync()
    {
        var admin = NewClient();
        var login = await TestAuth.LoginAsync(admin, AdminPhone);
        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
        var me = await login.Content.ReadFromJsonAsync<JsonElement>();
        return (admin, me.GetProperty("memberships")[0].GetProperty("groupId").GetGuid());
    }

    private static Task<HttpResponseMessage> AddPlayer(HttpClient admin, Guid groupId, string displayName, string phone)
        => admin.PostAsJsonAsync($"/api/groups/{groupId}/players", new { displayName, phone });

    private static async Task<string?> StatusOf(HttpClient c, string phone)
    {
        var r = await c.PostAsJsonAsync("/api/auth/phone", new { phone });
        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        return (await r.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("status").GetString();
    }

    private static Task<HttpResponseMessage> Activate(HttpClient c, string phone, string? password)
        => c.PostAsJsonAsync("/api/auth/first-access", new { phone, password });

    private static Task<HttpResponseMessage> Login(HttpClient c, string phone, string password)
        => c.PostAsJsonAsync("/api/auth/login", new { phone, password });

    private static async Task AssertRefused(HttpResponseMessage r, HttpStatusCode status, string code)
    {
        Assert.Equal(status, r.StatusCode);
        Assert.Equal(code, (await r.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString());
    }

    private async Task UpdateUser(string phone, Action<ApplicationUser> change)
    {
        using var scope = _factory.Services.CreateScope();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
        var user = await users.FindByNameAsync(phone);
        change(user!);
        Assert.True((await users.UpdateAsync(user!)).Succeeded);
    }

    [Fact]
    public async Task Pre_created_player_sets_password_once_and_then_uses_the_normal_login()
    {
        var (admin, groupId) = await AdminAsync();
        var added = await AddPlayer(admin, groupId, "  Novo Jogador ", "+55 (11) 96222-0001");
        Assert.Equal(HttpStatusCode.OK, added.StatusCode);
        var dto = await added.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("Novo Jogador", dto.GetProperty("registeredName").GetString());
        Assert.True(dto.GetProperty("awaitingFirstAccess").GetBoolean());

        var player = NewClient();
        Assert.Equal("first_access", await StatusOf(player, "(11) 96222-0001"));
        await AssertRefused(await Activate(player, "11962220001", "fraca"), HttpStatusCode.BadRequest, "weak_password");
        await AssertRefused(await Activate(player, "11962220001", null), HttpStatusCode.BadRequest, "password_required");
        // Senha recusada não gasta o primeiro acesso.
        Assert.Equal("first_access", await StatusOf(player, "11962220001"));

        var activated = await Activate(player, "11962220001", TestAuth.Password);
        Assert.Equal(HttpStatusCode.OK, activated.StatusCode);
        var me = await player.GetFromJsonAsync<JsonElement>("/api/auth/me");
        Assert.Equal("Novo Jogador", me.GetProperty("displayName").GetString());
        Assert.Equal("Player", me.GetProperty("memberships")[0].GetProperty("role").GetString());

        // Já ativada: nunca mais cria senha pelo celular, e a senha escolhida continua valendo.
        var other = NewClient();
        Assert.Equal("password", await StatusOf(other, "11962220001"));
        await AssertRefused(await Activate(other, "11962220001", "Invasor123"), HttpStatusCode.Conflict, "already_activated");
        Assert.Equal(HttpStatusCode.Unauthorized, (await Login(other, "11962220001", "Invasor123")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await Login(other, "11962220001", TestAuth.Password)).StatusCode);

        var players = await admin.GetFromJsonAsync<JsonElement>($"/api/groups/{groupId}/players");
        Assert.All(players.EnumerateArray(), p => Assert.False(p.GetProperty("awaitingFirstAccess").GetBoolean()));

        using var scope = _factory.Services.CreateScope();
        var audits = await scope.ServiceProvider.GetRequiredService<AppDbContext>().AuditEntries.AsNoTracking()
            .Where(a => a.Action == "auth.first_access" || a.Action == "player.added_by_admin").ToListAsync();
        Assert.Equal(2, audits.Count);
        Assert.All(audits, a => Assert.Equal("{}", a.PayloadJson));
    }

    [Fact]
    public async Task Used_account_without_password_does_not_go_back_to_first_access()
    {
        const string phone = "11962220002";
        Assert.Equal(HttpStatusCode.OK, (await NewClient().PostAsJsonAsync("/api/auth/register",
            new { phone, displayName = "Já Entrou", password = TestAuth.Password })).StatusCode);
        await UpdateUser(phone, u => u.PasswordHash = null);

        Assert.Equal("password", await StatusOf(NewClient(), phone));
        await AssertRefused(await Activate(NewClient(), phone, "Invasor123"), HttpStatusCode.Conflict, "already_activated");
    }

    [Fact]
    public async Task Admin_account_is_never_activated_by_phone_alone()
    {
        // Admin inicial sem senha e, no pior caso, com a marca ligada por engano.
        await UpdateUser(AdminPhone, u => u.AwaitingFirstAccess = true);

        Assert.Equal("password", await StatusOf(NewClient(), AdminPhone));
        await AssertRefused(await Activate(NewClient(), AdminPhone, "Invasor123"), HttpStatusCode.Conflict, "already_activated");
    }

    [Fact]
    public async Task Unknown_inactive_and_placeholder_phones_are_refused()
    {
        var (admin, groupId) = await AdminAsync();
        Assert.Equal(HttpStatusCode.OK, (await AddPlayer(admin, groupId, "Provisório", "11962220003")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await AddPlayer(admin, groupId, "Inativo", "11962220004")).StatusCode);
        // Contas pré-criadas em produção com número provisório: a sequência é previsível.
        await UpdateUser("11962220003", u => u.UserName = "00099900001");
        await UpdateUser("11962220004", u => u.IsActive = false);

        var c = NewClient();
        foreach (var phone in new[] { "11962229999", "00099900001", "11962220004" })
        {
            Assert.Equal("unknown", await StatusOf(c, phone));
            await AssertRefused(await Activate(c, phone, "Invasor123"), HttpStatusCode.NotFound, "unknown_phone");
        }
        await AssertRefused(await c.PostAsJsonAsync("/api/auth/phone", new { phone = "123" }), HttpStatusCode.BadRequest, "invalid_phone");
        Assert.Equal(HttpStatusCode.Unauthorized, (await c.GetAsync("/api/auth/me")).StatusCode);
    }

    [Fact]
    public async Task Simultaneous_activations_accept_only_one_password()
    {
        const string phone = "11962220005";
        var (admin, groupId) = await AdminAsync();
        Assert.Equal(HttpStatusCode.OK, (await AddPlayer(admin, groupId, "Disputado", phone)).StatusCode);

        var passwords = Enumerable.Range(0, 8).Select(i => $"Disputa{i}234").ToArray();
        var responses = await Task.WhenAll(passwords.Select(p => Activate(NewClient(), phone, p)));

        var winner = Assert.Single(passwords.Where((_, i) => responses[i].StatusCode == HttpStatusCode.OK));
        foreach (var refused in responses.Where(r => r.StatusCode != HttpStatusCode.OK))
            await AssertRefused(refused, HttpStatusCode.Conflict, "already_activated");
        foreach (var password in passwords.Take(3).Append(winner).Distinct())
            Assert.Equal(password == winner ? HttpStatusCode.OK : HttpStatusCode.Unauthorized,
                (await Login(NewClient(), phone, password)).StatusCode);

        using var scope = _factory.Services.CreateScope();
        Assert.Equal(1, await scope.ServiceProvider.GetRequiredService<AppDbContext>().AuditEntries.CountAsync(a => a.Action == "auth.first_access"));
    }

    [Fact]
    public async Task Password_defined_by_admin_also_ends_first_access()
    {
        const string phone = "11962220006";
        var (admin, groupId) = await AdminAsync();
        var dto = await (await AddPlayer(admin, groupId, "Senha do Admin", phone)).Content.ReadFromJsonAsync<JsonElement>();
        var url = $"/api/groups/{groupId}/players/{dto.GetProperty("playerProfileId").GetGuid()}/password";
        Assert.Equal(HttpStatusCode.NoContent, (await admin.PutAsJsonAsync(url, new { newPassword = TestAuth.Password })).StatusCode);
        await UpdateUser(phone, u => u.PasswordHash = null);

        await AssertRefused(await Activate(NewClient(), phone, "Invasor123"), HttpStatusCode.Conflict, "already_activated");
    }

    [Fact]
    public async Task Only_admin_adds_players_and_duplicated_or_invalid_data_changes_nothing()
    {
        var (admin, groupId) = await AdminAsync();
        var player = NewClient();
        Assert.Equal(HttpStatusCode.OK, (await player.PostAsJsonAsync("/api/auth/register",
            new { phone = "11962220007", displayName = "Jogador", password = TestAuth.Password })).StatusCode);

        Assert.Equal(HttpStatusCode.Unauthorized, (await AddPlayer(NewClient(), groupId, "Alguém", "11962220008")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await AddPlayer(player, groupId, "Alguém", "11962220008")).StatusCode);
        await AssertRefused(await AddPlayer(admin, groupId, "Repetido", "(11) 96222-0007"), HttpStatusCode.Conflict, "phone_in_use");
        await AssertRefused(await AddPlayer(admin, groupId, "x", "11962220008"), HttpStatusCode.BadRequest, "invalid_name");
        await AssertRefused(await AddPlayer(admin, groupId, "Alguém", "00099900002"), HttpStatusCode.BadRequest, "invalid_phone");
        Assert.Equal("unknown", await StatusOf(NewClient(), "11962220008"));

        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        Assert.Equal(2, await db.Users.CountAsync());
        Assert.Equal(2, await db.PlayerProfiles.CountAsync());
    }

    [Fact]
    public async Task Admin_corrects_phone_only_before_first_access()
    {
        var (admin, groupId) = await AdminAsync();
        Assert.Equal(HttpStatusCode.OK, (await AddPlayer(admin, groupId, "Outro", "11962220010")).StatusCode);
        var dto = await (await AddPlayer(admin, groupId, "Provisório", "11962220011")).Content.ReadFromJsonAsync<JsonElement>();
        var url = $"/api/groups/{groupId}/players/{dto.GetProperty("playerProfileId").GetGuid()}/phone";

        await AssertRefused(await admin.PutAsJsonAsync(url, new { phone = "11962220010" }), HttpStatusCode.Conflict, "phone_in_use");
        await AssertRefused(await admin.PutAsJsonAsync(url, new { phone = "123" }), HttpStatusCode.BadRequest, "invalid_phone");
        var changed = await admin.PutAsJsonAsync(url, new { phone = "(11) 96222-0012" });
        Assert.Equal(HttpStatusCode.OK, changed.StatusCode);
        Assert.Equal("11962220012", (await changed.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("phone").GetString());

        var player = NewClient();
        Assert.Equal("unknown", await StatusOf(player, "11962220011"));
        Assert.Equal(HttpStatusCode.OK, (await Activate(player, "11962220012", TestAuth.Password)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await player.PutAsJsonAsync(url, new { phone = "11962220013" })).StatusCode);
        await AssertRefused(await admin.PutAsJsonAsync(url, new { phone = "11962220013" }), HttpStatusCode.Conflict, "already_activated");
        Assert.Equal(HttpStatusCode.OK, (await Login(NewClient(), "11962220012", TestAuth.Password)).StatusCode);
    }

    [Fact]
    public async Task Phone_checks_are_limited_without_blocking_the_password_login()
    {
        var (_, _) = await AdminAsync();
        var c = NewClient();
        var statuses = new List<HttpStatusCode>();
        for (var i = 0; i < 125 && !statuses.Contains(HttpStatusCode.TooManyRequests); i++)
            statuses.Add((await c.PostAsJsonAsync("/api/auth/phone", new { phone = $"1196333{i:0000}" })).StatusCode);

        Assert.Contains(HttpStatusCode.TooManyRequests, statuses);
        Assert.Equal(HttpStatusCode.TooManyRequests, (await Activate(c, "11962220014", TestAuth.Password)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await Login(c, AdminPhone, TestAuth.Password)).StatusCode);
    }

    [Fact]
    public async Task Open_registration_is_closed_by_default()
    {
        var closed = _factory.WithWebHostBuilder(b => b.ConfigureAppConfiguration((_, config) =>
            // Nulo por cima da variável do TestAuth: vale como chave ausente, que é o caso de produção.
            config.AddInMemoryCollection(new Dictionary<string, string?> { ["Auth:AllowSelfRegistration"] = null }))).CreateClient();
        await AssertRefused(await closed.PostAsJsonAsync("/api/auth/register",
            new { phone = "11962220015", displayName = "Desconhecido", password = TestAuth.Password }), HttpStatusCode.Forbidden, "registration_closed");
        Assert.Equal("unknown", await StatusOf(closed, "11962220015"));
    }

    [Fact]
    public async Task Migration_marks_only_players_who_never_entered()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>().UseSqlite($"Data Source=first-access-upgrade-{Guid.NewGuid():N}.db").Options;
        Guid neverEntered = Guid.NewGuid(), withPassword = Guid.NewGuid(), withSession = Guid.NewGuid(), adminId = Guid.NewGuid(), outsider = Guid.NewGuid();
        await using (var db = new AppDbContext(options))
        {
            await db.GetService<IMigrator>().MigrateAsync("20261220000000_PlayerRolesAndGoalkeeperLimits");
            var group = new FootballGroup { Id = Guid.NewGuid(), Name = "G", Slug = "g", TimeZoneId = "America/Sao_Paulo" };
            db.FootballGroups.Add(group);
            await db.SaveChangesAsync();
            foreach (var (id, hash, role) in new[]
            {
                (neverEntered, null, GroupRole.Player), (withPassword, "hash", GroupRole.Player),
                (withSession, null, GroupRole.Player), (adminId, null, GroupRole.Admin), (outsider, (string?)null, (GroupRole?)null)
            })
            {
                await db.Database.ExecuteSqlAsync($"""
                    INSERT INTO "AspNetUsers" ("Id","UserName","NormalizedUserName","DisplayName","IsActive","CreatedAt","EmailConfirmed","PhoneNumberConfirmed","TwoFactorEnabled","LockoutEnabled","AccessFailedCount","PasswordHash")
                    VALUES ({id}, {id.ToString()}, {id.ToString()}, 'x', 1, '2026-12-01', 0, 1, 0, 1, 0, {hash})
                    """);
                if (role is { } r)
                    db.GroupMemberships.Add(new GroupMembership { Id = Guid.NewGuid(), GroupId = group.Id, UserId = id, Role = r, Status = MembershipStatus.Active });
            }
            db.UserSessions.Add(new UserSession { Id = Guid.NewGuid(), UserId = withSession, CreatedAt = DateTimeOffset.UtcNow, ExpiresAt = DateTimeOffset.UtcNow });
            await db.SaveChangesAsync();
        }

        await using (var db = new AppDbContext(options))
        {
            await db.Database.MigrateAsync();
            Assert.Equal([neverEntered], await db.Users.Where(u => u.AwaitingFirstAccess).Select(u => u.Id).ToListAsync());
        }
    }
}
