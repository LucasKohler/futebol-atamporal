using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text.Json;
using FutebolAtemporal.Application.Notifications;
using FutebolAtemporal.Domain.Entities;
using FutebolAtemporal.Domain.Enums;
using FutebolAtemporal.Domain.Services;
using FutebolAtemporal.Infrastructure.Identity;
using FutebolAtemporal.Infrastructure.Notifications;
using FutebolAtemporal.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;

namespace FutebolAtemporal.Api.Tests;

/// <summary>
/// Ciclo de vida push x sessão (inscrição só recebe enquanto a sessão que a gravou vale) e
/// corte de versão do cookie/migration (versão antiga não aceita cookie v2; rollback não ressuscita sessões v1).
/// </summary>
public class SessionPushLifecycleApiTests : IClassFixture<WebApplicationFactory<Program>>
{
    private const string AdminPhone = "11999999999";
    private readonly WebApplicationFactory<Program> _factory;

    public SessionPushLifecycleApiTests(WebApplicationFactory<Program> factory)
    {
        _factory = factory.WithWebHostBuilder(builder =>
        {
            builder.UseEnvironment("Testing");
            builder.UseSetting("Database:UseSqlite", "true");
            builder.UseSetting("ConnectionStrings:Default", $"Data Source=session-push-{Guid.NewGuid():N}.db");
            builder.UseSetting("Seed:AdminPhone", AdminPhone);
            builder.UseSetting("WebPush:Mode", "Simulator");
        });
    }

    private HttpClient NewClient() => _factory.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });

    private static (string P256dh, string Auth) Keys()
    {
        using var ecdh = ECDiffieHellman.Create(ECCurve.NamedCurves.nistP256);
        var p = ecdh.ExportParameters(false);
        var raw = new byte[65];
        raw[0] = 0x04;
        p.Q.X!.CopyTo(raw, 1);
        p.Q.Y!.CopyTo(raw, 33);
        return (NotificationPolicies.ToBase64Url(raw), NotificationPolicies.ToBase64Url(RandomNumberGenerator.GetBytes(16)));
    }

    private async Task<(HttpClient Client, Guid UserId)> RegisterAsync(HttpClient c, string phone, string name)
    {
        var reg = await c.PostAsJsonAsync("/api/auth/register", new { phone, displayName = name, password = TestAuth.Password });
        Assert.Equal(HttpStatusCode.OK, reg.StatusCode);
        return (c, (await reg.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid());
    }

    private static async Task SubscribeAsync(HttpClient c, string endpoint, (string P256dh, string Auth) keys)
        => Assert.Equal(HttpStatusCode.OK,
            (await TestAuth.SubscribePushAsync(c, new { endpoint, keys = new { p256dh = keys.P256dh, auth = keys.Auth } })).StatusCode);

    [Fact]
    public async Task Push_is_delivered_only_while_the_session_that_subscribed_is_valid()
    {
        var admin = NewClient();
        var login = await TestAuth.LoginAsync(admin, AdminPhone);
        var groupId = (await login.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("memberships")[0].GetProperty("groupId").GetGuid();

        string Ep(string tag) => $"https://fcm.googleapis.com/fcm/send/{tag}-{Guid.NewGuid():N}";

        // Sessão válida: recebe.
        var (okClient, okUser) = await RegisterAsync(NewClient(), "11963000001", "Valida");
        var epOk = Ep("ok");
        await SubscribeAsync(okClient, epOk, Keys());

        // Logout direto pela API, sem DELETE da inscrição antes.
        var (outClient, outUser) = await RegisterAsync(NewClient(), "11963000002", "Saiu");
        var epLogout = Ep("logout");
        await SubscribeAsync(outClient, epLogout, Keys());
        Assert.Equal(HttpStatusCode.NoContent, (await outClient.PostAsync("/api/auth/logout", null)).StatusCode);

        // Sessão expirada no servidor (validade fixa).
        var (expClient, expUser) = await RegisterAsync(NewClient(), "11963000003", "Expirou");
        var epExpired = Ep("expired");
        await SubscribeAsync(expClient, epExpired, Keys());

        // Reset/recuperação de senha (troca do carimbo de segurança).
        var (resetClient, resetUser) = await RegisterAsync(NewClient(), "11963000004", "Reset");
        var epReset = Ep("reset");
        await SubscribeAsync(resetClient, epReset, Keys());

        // Troca de conta no mesmo navegador sem DELETE: Q entra por cima da sessão de S.
        var shared = NewClient();
        var (_, switchedUser) = await RegisterAsync(shared, "11963000005", "Trocada");
        var epSwitch = Ep("switch");
        await SubscribeAsync(shared, epSwitch, Keys());
        await RegisterAsync(NewClient(), "11963000006", "Outra Conta");
        Assert.Equal(HttpStatusCode.OK, (await shared.PostAsJsonAsync("/api/auth/login", new { phone = "11963000006", password = TestAuth.Password })).StatusCode);

        // Saiu e entrou de novo: a sincronização do app regrava a mesma inscrição na sessão nova e volta a receber.
        var (backClient, backUser) = await RegisterAsync(NewClient(), "11963000007", "Voltou");
        var epBack = Ep("back");
        var backKeys = Keys();
        await SubscribeAsync(backClient, epBack, backKeys);
        Assert.Equal(HttpStatusCode.NoContent, (await backClient.PostAsync("/api/auth/logout", null)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await backClient.PostAsJsonAsync("/api/auth/login", new { phone = "11963000007", password = TestAuth.Password })).StatusCode);
        await SubscribeAsync(backClient, epBack, backKeys);

        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            foreach (var s in await db.UserSessions.Where(s => s.UserId == expUser).ToListAsync())
                s.ExpiresAt = DateTimeOffset.UtcNow.AddMinutes(-1);
            await db.SaveChangesAsync();

            var users = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
            await users.UpdateSecurityStampAsync((await users.FindByIdAsync(resetUser.ToString()))!);

            // Logout e novo login por cima desativam explicitamente as inscrições da sessão encerrada.
            Assert.False((await db.PushSubscriptions.AsNoTracking().SingleAsync(s => s.Endpoint == epLogout)).IsActive);
            Assert.False((await db.PushSubscriptions.AsNoTracking().SingleAsync(s => s.Endpoint == epSwitch)).IsActive);
            Assert.True((await db.PushSubscriptions.AsNoTracking().SingleAsync(s => s.Endpoint == epBack)).IsActive);
        }

        var req = new HttpRequestMessage(HttpMethod.Post, $"/api/groups/{groupId}/admin/notifications/broadcast")
        {
            Content = JsonContent.Create(new { audience = "AllMembers", title = "Aviso", body = "Teste de sessão", actionUrl = "/" })
        };
        req.Headers.Add("Idempotency-Key", Guid.NewGuid().ToString("N"));
        Assert.Equal(HttpStatusCode.Created, (await admin.SendAsync(req)).StatusCode);

        var watched = new[] { okUser, outUser, expUser, resetUser, switchedUser, backUser };
        var runner = _factory.Services.GetRequiredService<INotificationDispatchRunner>();
        for (var i = 0; i < 40; i++)
        {
            await runner.ProcessPendingAsync();
            using var scope = _factory.Services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var pending = await db.UserNotifications.AsNoTracking()
                .Where(n => watched.Contains(n.UserId) && n.Category == NotificationCategory.AdminBroadcast)
                .CountAsync(n => n.PushState == NotificationPushState.Pending);
            if (pending == 0) break;
            await Task.Delay(100);
        }

        var sent = _factory.Services.GetRequiredService<SimulatedWebPushStore>().Sent.Select(s => s.Endpoint).ToHashSet();
        Assert.Contains(epOk, sent);
        Assert.Contains(epBack, sent);
        Assert.DoesNotContain(epLogout, sent);
        Assert.DoesNotContain(epExpired, sent);
        Assert.DoesNotContain(epReset, sent);
        Assert.DoesNotContain(epSwitch, sent);
    }

    [Fact]
    public async Task Cleanup_preserves_live_sessions_revoked_cookies_before_expiry_and_push_delivery_history()
    {
        var active = NewClient();
        var (_, userId) = await RegisterAsync(active, "11963000011", "Limpeza de sessões");
        var expired = NewClient();
        var login = await expired.PostAsJsonAsync("/api/auth/login", new { phone = "11963000011", password = TestAuth.Password });
        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
        var groupId = (await login.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("memberships")[0].GetProperty("groupId").GetGuid();
        const string activeEndpoint = "https://fcm.googleapis.com/fcm/send/cleanup-active";
        const string expiredEndpoint = "https://fcm.googleapis.com/fcm/send/cleanup-expired";
        const string revokedEndpoint = "https://fcm.googleapis.com/fcm/send/cleanup-old-revoked";
        await SubscribeAsync(active, activeEndpoint, Keys());
        await SubscribeAsync(expired, expiredEndpoint, Keys());
        await SubscribeAsync(expired, revokedEndpoint, Keys());

        var now = DateTimeOffset.UtcNow;
        var beforeExpiry = now.AddMinutes(-2);
        var expiredAt = now.AddMinutes(-1);
        var retainedExpiry = now.AddMinutes(1);
        var previouslyRevoked = now.AddDays(-3);
        var retainedRevokedId = Guid.NewGuid();
        var oldRevokedId = Guid.NewGuid();
        Guid activeSessionId;
        Guid expiredSessionId;
        Guid expiredSubscriptionId;
        var deliveryId = Guid.NewGuid();
        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var oldSub = await db.PushSubscriptions.SingleAsync(s => s.Endpoint == expiredEndpoint);
            var oldRevokedSub = await db.PushSubscriptions.SingleAsync(s => s.Endpoint == revokedEndpoint);
            var activeSub = await db.PushSubscriptions.SingleAsync(s => s.Endpoint == activeEndpoint);
            expiredSubscriptionId = oldSub.Id;
            expiredSessionId = oldSub.SessionId!.Value;
            activeSessionId = activeSub.SessionId!.Value;
            var oldSession = await db.UserSessions.SingleAsync(s => s.Id == expiredSessionId);
            oldSession.CreatedAt = expiredAt.AddDays(-28);
            oldSession.ExpiresAt = expiredAt.ToOffset(TimeSpan.FromHours(-3));

            db.UserSessions.AddRange(
                new UserSession { Id = oldRevokedId, UserId = userId, CreatedAt = expiredAt.AddDays(-28), ExpiresAt = expiredAt, RevokedAt = previouslyRevoked },
                new UserSession { Id = retainedRevokedId, UserId = userId, CreatedAt = retainedExpiry.AddDays(-28), ExpiresAt = retainedExpiry, RevokedAt = now.AddHours(-2) });
            oldRevokedSub.SessionId = oldRevokedId;
            oldRevokedSub.IsActive = false;
            oldRevokedSub.DeactivatedAt = previouslyRevoked;

            var campaign = new NotificationCampaign { Id = Guid.NewGuid(), GroupId = groupId, Title = "Teste", Body = "Teste", ActionUrl = "/" };
            var notification = new UserNotification { Id = Guid.NewGuid(), GroupId = groupId, UserId = userId, CampaignId = campaign.Id,
                Title = campaign.Title, Body = campaign.Body, ActionUrl = "/", PushState = NotificationPushState.Sent };
            db.NotificationCampaigns.Add(campaign);
            db.UserNotifications.Add(notification);
            db.NotificationDeliveries.Add(new NotificationDelivery { Id = deliveryId, NotificationId = notification.Id, SubscriptionId = oldSub.Id, SentAt = now.AddHours(-2) });
            await db.SaveChangesAsync();
        }

        using (var scope = _factory.Services.CreateScope())
        {
            var cleanup = scope.ServiceProvider.GetRequiredService<UserSessionCleanup>();
            Assert.Equal(0, await cleanup.PurgeExpiredAsync(beforeExpiry, default));
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var expiring = await db.UserSessions.AsNoTracking().SingleAsync(s => s.Id == expiredSessionId);
            Assert.True(SessionCookieEvents.IsActive(expiring, expiring.SecurityStamp, beforeExpiry));
            Assert.False(SessionCookieEvents.IsActive(expiring, expiring.SecurityStamp, now));
            Assert.Equal(2, await cleanup.PurgeExpiredAsync(now, default));
            Assert.Equal(0, await cleanup.PurgeExpiredAsync(now, default));
            var remainingSessionIds = await db.UserSessions.Where(s => s.UserId == userId).Select(s => s.Id).ToListAsync();
            Assert.DoesNotContain(expiredSessionId, remainingSessionIds);
            Assert.DoesNotContain(oldRevokedId, remainingSessionIds);
            Assert.Contains(activeSessionId, remainingSessionIds);
            Assert.Contains(retainedRevokedId, remainingSessionIds);
            var subscriptions = await db.PushSubscriptions.Where(s => s.UserId == userId).ToDictionaryAsync(s => s.Endpoint);
            Assert.True(subscriptions[activeEndpoint].IsActive);
            Assert.Equal(activeSessionId, subscriptions[activeEndpoint].SessionId);
            Assert.False(subscriptions[expiredEndpoint].IsActive);
            Assert.Null(subscriptions[expiredEndpoint].SessionId);
            Assert.Equal(now, subscriptions[expiredEndpoint].DeactivatedAt);
            Assert.Null(subscriptions[revokedEndpoint].SessionId);
            Assert.Equal(previouslyRevoked, subscriptions[revokedEndpoint].DeactivatedAt);
            Assert.Equal(expiredSubscriptionId, (await db.NotificationDeliveries.SingleAsync(d => d.Id == deliveryId)).SubscriptionId);
        }

        Assert.Equal(HttpStatusCode.OK, (await active.GetAsync("/api/auth/me")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await expired.GetAsync("/api/auth/me")).StatusCode);
        await SubscribeAsync(active, expiredEndpoint, Keys());
        using var check = _factory.Services.CreateScope();
        var rebound = await check.ServiceProvider.GetRequiredService<AppDbContext>().PushSubscriptions.SingleAsync(s => s.Endpoint == expiredEndpoint);
        Assert.Equal(expiredSubscriptionId, rebound.Id);
        Assert.Equal(activeSessionId, rebound.SessionId);
        Assert.True(rebound.IsActive);
    }

    [Fact]
    public async Task Revocation_after_provider_acceptance_preserves_that_send_and_blocks_the_next_call()
    {
        var admin = NewClient();
        var login = await TestAuth.LoginAsync(admin, AdminPhone);
        var groupId = (await login.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("memberships")[0].GetProperty("groupId").GetGuid();
        var player = NewClient();
        var (_, userId) = await RegisterAsync(player, "11963000012", "Revogação em voo");
        const string first = "https://fcm.googleapis.com/fcm/send/revocation-first";
        const string second = "https://fcm.googleapis.com/fcm/send/revocation-second";
        await SubscribeAsync(player, first, Keys());
        await SubscribeAsync(player, second, Keys());
        var notificationId = Guid.NewGuid();

        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var campaign = new NotificationCampaign { Id = Guid.NewGuid(), GroupId = groupId, Title = "Teste", Body = "Teste", ActionUrl = "/" };
            db.NotificationCampaigns.Add(campaign);
            db.UserNotifications.Add(new UserNotification { Id = notificationId, GroupId = groupId, UserId = userId, CampaignId = campaign.Id,
                Title = campaign.Title, Body = campaign.Body, ActionUrl = "/", PushState = NotificationPushState.Pending });
            await db.SaveChangesAsync();
        }

        var store = _factory.Services.GetRequiredService<SimulatedWebPushStore>();
        store.Overrides[first] = store.Overrides[second] = (_, _) =>
        {
            // O primeiro pedido já chegou ao provedor simulado. Mantém as inscrições
            // ativas para provar que a revalidação da sessão é quem impede a segunda chamada.
            using var scope = _factory.Services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.UserSessions.Single(s => s.UserId == userId).RevokedAt = DateTimeOffset.UtcNow;
            db.SaveChanges();
            return new WebPushSendResult(WebPushSendOutcome.Sent, 201);
        };
        await _factory.Services.GetRequiredService<INotificationDispatchRunner>().ProcessPendingAsync();
        var accepted = Assert.Single(store.Sent, s => s.Payload.Id == notificationId);
        Assert.Equal(201, accepted.Result.StatusCode);
        using var check = _factory.Services.CreateScope();
        var checkDb = check.ServiceProvider.GetRequiredService<AppDbContext>();
        var delivery = Assert.Single(await checkDb.NotificationDeliveries.Where(d => d.NotificationId == notificationId).ToListAsync());
        Assert.Equal(accepted.SubscriptionId, delivery.SubscriptionId);
    }

    [Fact]
    public async Task Cookie_v2_is_unreadable_by_the_v1_format_and_v1_tickets_are_rejected()
    {
        var c = _factory.CreateClient(new WebApplicationFactoryClientOptions { HandleCookies = false });
        await TestAuth.LoginAsync(NewClient(), AdminPhone); // garante o seed/admin
        var reg = await c.PostAsJsonAsync("/api/auth/register", new { phone = "11963000010", displayName = "Versao", password = TestAuth.Password });
        Assert.Equal(HttpStatusCode.OK, reg.StatusCode);
        var cookie = reg.Headers.GetValues("Set-Cookie").First(v => v.StartsWith("fa_auth=", StringComparison.Ordinal)).Split(';')[0]["fa_auth=".Length..];

        var dp = _factory.Services.GetRequiredService<IDataProtectionProvider>();
        var v2 = new TicketDataFormat(dp.CreateProtector(SessionCookieEvents.TicketPurpose));
        // Formato padrão do Identity (o que a versão antiga usa para o esquema Identity.Application).
        var v1 = new TicketDataFormat(dp.CreateProtector(
            "Microsoft.AspNetCore.Authentication.Cookies.CookieAuthenticationMiddleware", IdentityConstants.ApplicationScheme, "v2"));

        // Versão antiga (rollback/réplica antiga com as mesmas chaves) não consegue ler o cookie novo.
        var ticket = v2.Unprotect(cookie);
        Assert.NotNull(ticket);
        Assert.Null(v1.Unprotect(cookie));

        // Versão nova recusa o mesmo ticket (sessão válida, carimbo certo) se vier no formato v1.
        var asV1 = v1.Protect(ticket!);
        var me = new HttpRequestMessage(HttpMethod.Get, "/api/auth/me");
        me.Headers.Add("Cookie", $"fa_auth={asV1}");
        var res = await c.SendAsync(me);
        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
        Assert.False(res.Headers.Contains("Set-Cookie"));

        var ok = new HttpRequestMessage(HttpMethod.Get, "/api/auth/me");
        ok.Headers.Add("Cookie", $"fa_auth={cookie}");
        Assert.Equal(HttpStatusCode.OK, (await c.SendAsync(ok)).StatusCode);
    }

    [Fact]
    public async Task UserSessions_migration_rotates_security_stamps_and_down_up_round_trips()
    {
        var file = $"session-migration-{Guid.NewGuid():N}.db";
        var options = new DbContextOptionsBuilder<AppDbContext>().UseSqlite($"Data Source={file}").Options;
        const string previous = "20261127054850_PwaNotificationCooldown";
        var userId = Guid.NewGuid();
        try
        {
            await using (var db = new AppDbContext(options))
            {
                await db.GetService<IMigrator>().MigrateAsync(previous);
                // Usuário existente antes do deploy, com carimbo que cookies v1 carregam.
                await db.Database.ExecuteSqlInterpolatedAsync($@"
                    INSERT INTO ""AspNetUsers"" (""Id"", ""DisplayName"", ""IsActive"", ""CreatedAt"", ""SecurityStamp"",
                        ""EmailConfirmed"", ""PhoneNumberConfirmed"", ""TwoFactorEnabled"", ""LockoutEnabled"", ""AccessFailedCount"")
                    VALUES ({userId}, {"Antigo"}, 1, {DateTimeOffset.UtcNow}, {"STAMP-V1"}, 0, 0, 0, 1, 0)");
            }

            await using (var db = new AppDbContext(options))
            {
                await db.Database.MigrateAsync();
                var stamp = await db.Users.AsNoTracking().Where(u => u.Id == userId).Select(u => u.SecurityStamp).SingleAsync();
                Assert.NotEqual("STAMP-V1", stamp);
                Assert.Matches("^[0-9A-F]{32}$", stamp!);
            }

            // Down e Up de novo funcionam (SQLite reconstrói a tabela ao remover a coluna).
            // Volta manualmente a base ao estado imediatamente anterior à migração forward-only,
            // para não chamar o Down proibido de AllowMultiplePlayerAwards.
            await using (var db = new AppDbContext(options))
            {
                await db.Database.ExecuteSqlRawAsync("""DROP INDEX "IX_PlayerAwards_MatchId_Type_PlayerProfileId";""");
                await db.Database.ExecuteSqlRawAsync("""CREATE UNIQUE INDEX "IX_PlayerAwards_MatchId_Type" ON "PlayerAwards" ("MatchId", "Type");""");
                await db.Database.ExecuteSqlRawAsync("""ALTER TABLE "PlayerAwards" DROP COLUMN "CreatedAt";""");
                await db.Database.ExecuteSqlRawAsync("""DELETE FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261219170000_AllowMultiplePlayerAwards';""");
                await db.GetService<IMigrator>().MigrateAsync(previous);
                await db.Database.MigrateAsync();
                Assert.Empty(await db.UserSessions.ToListAsync());
            }
        }
        finally
        {
            Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
            if (File.Exists(file)) File.Delete(file);
        }
    }
}
