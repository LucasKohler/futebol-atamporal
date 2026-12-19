using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FutebolAtemporal.Domain.Entities;
using FutebolAtemporal.Domain.Enums;
using FutebolAtemporal.Infrastructure.Persistence;
using FutebolAtemporal.Infrastructure.Services;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace FutebolAtemporal.Api.Tests;

public class BootstrapApiTests : IClassFixture<WebApplicationFactory<Program>>
{
    private const string AdminPhone = "11999999999";
    private readonly WebApplicationFactory<Program> _factory;
    private static readonly JsonSerializerOptions JsonOptions = new() { PropertyNameCaseInsensitive = true };

    public BootstrapApiTests(WebApplicationFactory<Program> factory)
    {
        _factory = factory.WithWebHostBuilder(builder =>
        {
            builder.UseSetting("Database:UseSqlite", "true");
            builder.UseSetting("ConnectionStrings:Default", $"Data Source=bootstrap-{Guid.NewGuid():N}.db");
            builder.UseSetting("Seed:AdminPhone", AdminPhone);
            builder.UseSetting("WebPush:Mode", "Simulator");
        });
    }

    private HttpClient CreateClient() =>
        _factory.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });

    private static async Task<JsonElement> JsonAsync(HttpResponseMessage response) =>
        await response.Content.ReadFromJsonAsync<JsonElement>(JsonOptions);

    [Fact]
    public async Task Anonymous_gets_401_without_sensitive_data()
    {
        var client = CreateClient();

        var response = await client.GetAsync("/api/home/bootstrap");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        var body = await response.Content.ReadAsStringAsync();
        Assert.DoesNotContain(AdminPhone, body);
        Assert.DoesNotContain("Administrador", body);
        Assert.DoesNotContain("futebol-atemporal", body, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task Authenticated_with_group_returns_bootstrap_matching_individual_endpoints()
    {
        var client = CreateClient();
        var login = await TestAuth.LoginAsync(client, AdminPhone);
        Assert.Equal(HttpStatusCode.OK, login.StatusCode);

        var me = await JsonAsync(await client.GetAsync("/api/auth/me"));
        var userId = me.GetProperty("id").GetGuid();
        var groupId = me.GetProperty("memberships")[0].GetProperty("groupId").GetGuid();
        var profileId = me.GetProperty("playerProfileId").GetGuid();

        var create = await client.PostAsJsonAsync("/api/matches", new
        {
            groupId,
            title = "Pelada Bootstrap",
            startsAt = DateTimeOffset.UtcNow.AddDays(3),
            location = "Arena",
            playerLimit = 14,
            openRegistrations = true
        });
        Assert.Equal(HttpStatusCode.OK, create.StatusCode);
        var matchId = (await JsonAsync(create)).GetProperty("id").GetGuid();

        var baseTime = DateTimeOffset.UtcNow.AddSeconds(-10);
        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var campaign = new NotificationCampaign
            {
                Id = Guid.NewGuid(),
                GroupId = groupId,
                Source = NotificationSource.AdminBroadcast,
                Category = NotificationCategory.AdminBroadcast,
                Audience = NotificationAudience.AllMembers,
                Title = "Aviso bootstrap",
                Body = "Notificação de teste",
                ActionUrl = "/",
                RecipientCount = 2
            };
            db.NotificationCampaigns.Add(campaign);
            db.UserNotifications.AddRange(
                new UserNotification
                {
                    Id = Guid.NewGuid(), GroupId = groupId, UserId = userId, CampaignId = campaign.Id,
                    Category = NotificationCategory.AdminBroadcast, Title = campaign.Title, Body = campaign.Body,
                    ActionUrl = "/", PushState = NotificationPushState.Pending, CreatedAt = baseTime
                },
                new UserNotification
                {
                    Id = Guid.NewGuid(), GroupId = groupId, UserId = userId, CampaignId = campaign.Id,
                    Category = NotificationCategory.AdminBroadcast, Title = campaign.Title, Body = campaign.Body,
                    ActionUrl = "/", PushState = NotificationPushState.Pending, CreatedAt = baseTime.AddSeconds(1)
                });
            await db.SaveChangesAsync();
        }

        var bootstrapResponse = await client.GetAsync("/api/home/bootstrap");
        Assert.Equal(HttpStatusCode.OK, bootstrapResponse.StatusCode);
        var bootstrap = await JsonAsync(bootstrapResponse);

        // user
        var user = bootstrap.GetProperty("user");
        Assert.Equal(me.GetProperty("id").GetGuid(), user.GetProperty("id").GetGuid());
        Assert.Equal(me.GetProperty("phone").GetString(), user.GetProperty("phone").GetString());
        Assert.Equal(me.GetProperty("displayName").GetString(), user.GetProperty("displayName").GetString());
        Assert.Equal(me.GetProperty("playerProfileId").GetGuid(), user.GetProperty("playerProfileId").GetGuid());

        // group
        var currentGroup = await JsonAsync(await client.GetAsync("/api/groups/current"));
        var group = bootstrap.GetProperty("group");
        Assert.Equal(groupId, group.GetProperty("id").GetGuid());
        Assert.Equal(currentGroup.GetProperty("id").GetGuid(), group.GetProperty("id").GetGuid());
        Assert.Equal(currentGroup.GetProperty("slug").GetString(), group.GetProperty("slug").GetString());

        // upcoming
        var upcomingResponse = await client.GetAsync($"/api/matches/upcoming?groupId={groupId}");
        Assert.Equal(HttpStatusCode.OK, upcomingResponse.StatusCode);
        var upcoming = await JsonAsync(upcomingResponse);
        var bootstrapUpcoming = bootstrap.GetProperty("upcoming");
        Assert.Equal(matchId, bootstrapUpcoming.GetProperty("match").GetProperty("id").GetGuid());
        Assert.Equal(upcoming.GetProperty("match").GetProperty("id").GetGuid(), bootstrapUpcoming.GetProperty("match").GetProperty("id").GetGuid());
        Assert.Equal(upcoming.GetProperty("version").GetInt32(), bootstrapUpcoming.GetProperty("version").GetInt32());

        // myPayments
        var payments = await JsonAsync(await client.GetAsync($"/api/groups/{groupId}/my-payments"));
        var bootstrapPayments = bootstrap.GetProperty("myPayments");
        Assert.Equal(payments.GetProperty("isMonthlyMember").GetBoolean(), bootstrapPayments.GetProperty("isMonthlyMember").GetBoolean());
        Assert.Equal(payments.GetProperty("currentPeriod").GetProperty("year").GetInt32(),
            bootstrapPayments.GetProperty("currentPeriod").GetProperty("year").GetInt32());

        // season: mês/ano locais do fuso do grupo, como a Home consulta
        var timeZoneId = group.GetProperty("timeZoneId").GetString()!;
        var localToday = GroupClock.LocalDate(DateTimeOffset.UtcNow, timeZoneId);
        var season = await JsonAsync(await client.GetAsync($"/api/groups/{groupId}/season?year={localToday.Year}&month={localToday.Month}"));
        var bootstrapSeason = bootstrap.GetProperty("season");
        Assert.Equal(localToday.Year, bootstrapSeason.GetProperty("year").GetInt32());
        Assert.Equal(localToday.Month, bootstrapSeason.GetProperty("month").GetInt32());
        Assert.Equal(season.GetProperty("year").GetInt32(), bootstrapSeason.GetProperty("year").GetInt32());
        Assert.Equal(season.GetProperty("month").GetInt32(), bootstrapSeason.GetProperty("month").GetInt32());
        Assert.Equal(season.GetProperty("timeZoneId").GetString(), bootstrapSeason.GetProperty("timeZoneId").GetString());
        Assert.Equal(season.GetProperty("rounds").GetArrayLength(), bootstrapSeason.GetProperty("rounds").GetArrayLength());

        // playerHistory
        var historyResponse = await client.GetAsync($"/api/players/{profileId}/history");
        Assert.Equal(HttpStatusCode.OK, historyResponse.StatusCode);
        var history = await JsonAsync(historyResponse);
        var bootstrapHistory = bootstrap.GetProperty("playerHistory");
        Assert.Equal(history.GetProperty("playerProfileId").GetGuid(), bootstrapHistory.GetProperty("playerProfileId").GetGuid());
        Assert.Equal(history.GetProperty("displayName").GetString(), bootstrapHistory.GetProperty("displayName").GetString());

        // notifications: 2 não lidas, mas o bootstrap limita a 1 item
        var notifications = await JsonAsync(await client.GetAsync($"/api/notifications/me?groupId={groupId}&limit=1"));
        var bootstrapNotifications = bootstrap.GetProperty("notifications");
        Assert.Equal(2, bootstrapNotifications.GetProperty("unreadCount").GetInt32());
        Assert.Equal(1, bootstrapNotifications.GetProperty("items").GetArrayLength());
        Assert.Equal(notifications.GetProperty("unreadCount").GetInt32(), bootstrapNotifications.GetProperty("unreadCount").GetInt32());
        Assert.Equal(notifications.GetProperty("push").GetProperty("mode").GetString(), bootstrapNotifications.GetProperty("push").GetProperty("mode").GetString());
        Assert.Equal(notifications.GetProperty("items").GetArrayLength(), bootstrapNotifications.GetProperty("items").GetArrayLength());
        Assert.Equal(notifications.GetProperty("nextCursor").GetGuid(), bootstrapNotifications.GetProperty("nextCursor").GetGuid());
    }

    [Fact]
    public async Task Authenticated_with_group_without_upcoming_returns_null_upcoming()
    {
        var client = CreateClient();
        Assert.Equal(HttpStatusCode.OK, (await TestAuth.LoginAsync(client, AdminPhone)).StatusCode);

        var response = await client.GetAsync("/api/home/bootstrap");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var bootstrap = await JsonAsync(response);
        Assert.Equal(JsonValueKind.Object, bootstrap.GetProperty("group").ValueKind);
        Assert.Equal(JsonValueKind.Null, bootstrap.GetProperty("upcoming").ValueKind);
        Assert.Equal(JsonValueKind.Object, bootstrap.GetProperty("myPayments").ValueKind);
        Assert.Equal(JsonValueKind.Object, bootstrap.GetProperty("season").ValueKind);
        Assert.Equal(JsonValueKind.Object, bootstrap.GetProperty("notifications").ValueKind);
    }

    [Fact]
    public async Task Authenticated_without_active_group_returns_200_with_null_group_data()
    {
        var client = CreateClient();
        var reg = await client.PostAsJsonAsync("/api/auth/register", new
        {
            phone = "11977778888",
            displayName = "Sem Grupo",
            password = TestAuth.Password
        });
        Assert.Equal(HttpStatusCode.OK, reg.StatusCode);
        var userId = (await JsonAsync(reg)).GetProperty("id").GetGuid();

        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var membership = await db.GroupMemberships.FirstAsync(m => m.UserId == userId);
            membership.Status = MembershipStatus.Inactive;
            await db.SaveChangesAsync();
        }

        var response = await client.GetAsync("/api/home/bootstrap");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var bootstrap = await JsonAsync(response);
        Assert.Equal(userId, bootstrap.GetProperty("user").GetProperty("id").GetGuid());
        Assert.Equal(JsonValueKind.Null, bootstrap.GetProperty("group").ValueKind);
        Assert.Equal(JsonValueKind.Null, bootstrap.GetProperty("upcoming").ValueKind);
        Assert.Equal(JsonValueKind.Null, bootstrap.GetProperty("myPayments").ValueKind);
        Assert.Equal(JsonValueKind.Null, bootstrap.GetProperty("season").ValueKind);
        Assert.Equal(JsonValueKind.Null, bootstrap.GetProperty("playerHistory").ValueKind);
        Assert.Equal(JsonValueKind.Null, bootstrap.GetProperty("notifications").ValueKind);
    }
}
