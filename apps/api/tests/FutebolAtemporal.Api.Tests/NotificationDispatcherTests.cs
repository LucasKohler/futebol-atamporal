using System.Data.Common;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FutebolAtemporal.Application.Notifications;
using FutebolAtemporal.Domain.Services;
using FutebolAtemporal.Infrastructure.Notifications;
using FutebolAtemporal.Infrastructure.Persistence;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;

namespace FutebolAtemporal.Api.Tests;

/// <summary>
/// A API fica ligada pelo keep-warm sem impedir o Neon de dormir (nenhuma consulta sem aviso pendente), e o push
/// sai durante a requisição que o pediu, enquanto o Cloud Run ainda dá CPU.
/// </summary>
public sealed class NotificationDispatcherTests : IClassFixture<WebApplicationFactory<Program>>
{
    private const string AdminPhone = "11999999999";
    private readonly WebApplicationFactory<Program> _factory;
    private readonly CommandCounter _commands = new();

    public NotificationDispatcherTests(WebApplicationFactory<Program> factory)
    {
        _factory = factory.WithWebHostBuilder(builder =>
        {
            builder.UseEnvironment("Testing");
            builder.UseSetting("Database:UseSqlite", "true");
            builder.UseSetting("ConnectionStrings:Default", $"Data Source=notif-dispatcher-{Guid.NewGuid():N}.db");
            builder.UseSetting("Seed:AdminPhone", AdminPhone);
            builder.UseSetting("WebPush:Mode", "Simulator");
            builder.ConfigureServices(services =>
                services.ConfigureDbContext<AppDbContext>(options => options.AddInterceptors(_commands)));
        });
    }

    [Fact]
    public void Without_pending_notification_the_dispatcher_sleeps_for_hours()
    {
        var now = DateTimeOffset.UtcNow;

        // O Neon dorme com 5 min sem consulta: qualquer espera curta aqui o manteria ligado o mês inteiro.
        Assert.True(NotificationDispatcher.NextWait(now, null) >= TimeSpan.FromHours(1));
        // Com retentativa marcada, acorda no horário dela.
        Assert.Equal(TimeSpan.FromMinutes(2), NotificationDispatcher.NextWait(now, now.AddMinutes(2)));
        // Vencida: logo, mas sem laço contínuo. Muito distante: a passada de segurança vem antes.
        Assert.Equal(NotificationDispatcher.MinimumWait, NotificationDispatcher.NextWait(now, now.AddMinutes(-5)));
        Assert.Equal(NotificationDispatcher.SafetyInterval, NotificationDispatcher.NextWait(now, now.AddDays(3)));
    }

    [Fact]
    public void Repeated_failures_space_out_the_retries()
    {
        Assert.Equal(TimeSpan.FromMinutes(1), NotificationDispatcher.FailureWait(1));
        Assert.Equal(TimeSpan.FromMinutes(4), NotificationDispatcher.FailureWait(3));
        Assert.Equal(NotificationDispatcher.SafetyInterval, NotificationDispatcher.FailureWait(1000));
    }

    [Fact]
    public async Task Health_used_by_the_keep_warm_job_never_touches_the_database()
    {
        var client = _factory.CreateClient();
        await WaitForQuietDatabaseAsync();
        var before = _commands.Count;

        for (var i = 0; i < 5; i++)
            Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/health")).StatusCode);
        await Task.Delay(300);

        Assert.Equal(before, _commands.Count);
    }

    [Fact]
    public async Task Push_is_already_sent_when_the_request_that_asked_for_it_ends()
    {
        var (admin, groupId) = await LoginAdminAsync();
        var endpoint = await SubscribeAsync("11965000001");
        // O envio leva um tempo: sem a espera, a resposta voltaria antes de ele terminar.
        Store.Overrides[endpoint] = (_, _) =>
        {
            Thread.Sleep(300);
            return new WebPushSendResult(WebPushSendOutcome.Sent, 201);
        };

        await BroadcastAsync(admin, groupId);

        Assert.Equal(1, await DeliveriesAsync(endpoint));
    }

    [Fact]
    public async Task Slow_push_provider_does_not_hold_the_screen_and_the_delivery_continues()
    {
        var (admin, groupId) = await LoginAdminAsync();
        var endpoint = await SubscribeAsync("11965000002");
        using var release = new ManualResetEventSlim();
        Store.Overrides[endpoint] = (_, _) =>
        {
            release.Wait(TimeSpan.FromSeconds(30));
            return new WebPushSendResult(WebPushSendOutcome.Sent, 201);
        };

        try
        {
            // Limite de 2 s por requisição; a folga cobre uma máquina lenta e ainda fica longe dos 30 s do provedor.
            await BroadcastAsync(admin, groupId).WaitAsync(TimeSpan.FromSeconds(15));
            Assert.Equal(0, await DeliveriesAsync(endpoint));
        }
        finally
        {
            release.Set();
        }

        for (var i = 0; i < 100 && await DeliveriesAsync(endpoint) == 0; i++) await Task.Delay(100);
        Assert.Equal(1, await DeliveriesAsync(endpoint));
    }

    private SimulatedWebPushStore Store => _factory.Services.GetRequiredService<SimulatedWebPushStore>();

    private async Task WaitForQuietDatabaseAsync()
    {
        for (var i = 0; i < 50; i++)
        {
            var seen = _commands.Count;
            await Task.Delay(200);
            if (seen == _commands.Count) return;
        }
        Assert.Fail("O banco continua recebendo consultas sem nenhuma requisição.");
    }

    private async Task<(HttpClient Admin, Guid GroupId)> LoginAdminAsync()
    {
        var admin = _factory.CreateClient();
        var login = await TestAuth.LoginAsync(admin, AdminPhone);
        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
        var body = await login.Content.ReadFromJsonAsync<JsonElement>();
        return (admin, body.GetProperty("memberships")[0].GetProperty("groupId").GetGuid());
    }

    private async Task<string> SubscribeAsync(string phone)
    {
        var player = _factory.CreateClient();
        var registered = await player.PostAsJsonAsync("/api/auth/register",
            new { phone, displayName = "Com push", password = TestAuth.Password });
        Assert.Equal(HttpStatusCode.OK, registered.StatusCode);

        var endpoint = $"https://fcm.googleapis.com/fcm/send/dispatcher-{Guid.NewGuid():N}";
        var (p256dh, _) = WebPushOptions.GenerateP256KeyPair();
        var auth = NotificationPolicies.ToBase64Url(Guid.NewGuid().ToByteArray());
        Assert.Equal(HttpStatusCode.OK,
            (await TestAuth.SubscribePushAsync(player, new { endpoint, keys = new { p256dh, auth } })).StatusCode);
        return endpoint;
    }

    private static async Task BroadcastAsync(HttpClient admin, Guid groupId)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, $"/api/groups/{groupId}/admin/notifications/broadcast")
        {
            Content = JsonContent.Create(new { audience = "AllMembers", title = "Teste", body = "Envio na requisição", actionUrl = "/" })
        };
        request.Headers.Add("Idempotency-Key", Guid.NewGuid().ToString("N"));
        Assert.Equal(HttpStatusCode.Created, (await admin.SendAsync(request)).StatusCode);
    }

    private async Task<int> DeliveriesAsync(string endpoint)
    {
        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.NotificationDeliveries.CountAsync(d =>
            db.PushSubscriptions.Any(s => s.Id == d.SubscriptionId && s.Endpoint == endpoint));
    }

    private sealed class CommandCounter : DbCommandInterceptor
    {
        private int _count;
        public int Count => Volatile.Read(ref _count);

        public override ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(
            DbCommand command, CommandEventData eventData, InterceptionResult<DbDataReader> result, CancellationToken cancellationToken = default)
        {
            Interlocked.Increment(ref _count);
            return base.ReaderExecutingAsync(command, eventData, result, cancellationToken);
        }

        public override InterceptionResult<DbDataReader> ReaderExecuting(
            DbCommand command, CommandEventData eventData, InterceptionResult<DbDataReader> result)
        {
            Interlocked.Increment(ref _count);
            return base.ReaderExecuting(command, eventData, result);
        }
    }
}
