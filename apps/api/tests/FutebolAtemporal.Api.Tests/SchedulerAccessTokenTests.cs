using System.Net;
using System.Text;
using FutebolAtemporal.Infrastructure.Services;

namespace FutebolAtemporal.Api.Tests;

/// <summary>
/// deploy-custo-zero, rodada 1: cache da credencial de metadados. O par token/expiração é uma referência
/// imutável trocada atomicamente e a validade nunca passa do <c>expires_in</c> anunciado — inclusive quando
/// ele é menor que a margem de 60s. Um 401 descarta apenas a credencial recusada e repete uma vez; falhas
/// nunca carregam o token em mensagens.
/// </summary>
public sealed class SchedulerAccessTokenTests
{
    private static readonly DateTimeOffset Start = new(2026, 12, 7, 10, 0, 0, TimeSpan.Zero);

    [Fact]
    public async Task Cached_token_never_outlives_the_announced_lifetime()
    {
        var clock = new SchedulerTestClock(Start);
        var metadata = new MetadataTokenHandler(expiresInSeconds: 5);
        var provider = new MetadataSchedulerAccessTokenProvider(new SingleClientFactory(metadata), clock);

        Assert.Equal("token-1", await provider.GetAccessTokenAsync());

        // Vida anunciada de 5s: 4s depois a credencial já não pode ser reutilizada (a margem antiga de 60s
        // esticava o cache para 30s, sobrevivendo ao prazo do provedor).
        clock.Now = Start.AddSeconds(4);
        Assert.Equal("token-2", await provider.GetAccessTokenAsync());
        Assert.Equal(2, metadata.Requests);
    }

    [Fact]
    public async Task Long_lived_token_is_reused_inside_its_window()
    {
        var clock = new SchedulerTestClock(Start);
        var metadata = new MetadataTokenHandler(expiresInSeconds: 3600);
        var provider = new MetadataSchedulerAccessTokenProvider(new SingleClientFactory(metadata), clock);

        Assert.Equal("token-1", await provider.GetAccessTokenAsync());
        clock.Now = Start.AddSeconds(3000);
        Assert.Equal("token-1", await provider.GetAccessTokenAsync());
        Assert.Equal(1, metadata.Requests);
    }

    [Fact]
    public async Task Unauthorized_response_invalidates_the_cached_token_and_retries_once()
    {
        var clock = new SchedulerTestClock(Start);
        var metadata = new MetadataTokenHandler(expiresInSeconds: 3600);
        var provider = new MetadataSchedulerAccessTokenProvider(new SingleClientFactory(metadata), clock);
        var scheduler = new UnauthorizedOnceHandler();
        var client = new CloudSchedulerJobClient(
            new SingleClientFactory(scheduler), provider, Options());

        var state = await client.GetAsync(CancellationToken.None);

        Assert.Equal("ENABLED", state.State);
        Assert.Equal(2, scheduler.Requests);
        // A segunda tentativa saiu com um token novo, obtido depois de invalidar o recusado.
        Assert.Equal(2, metadata.Requests);
        Assert.Equal(2, scheduler.Tokens.Distinct(StringComparer.Ordinal).Count());
    }

    [Fact]
    public async Task Repeated_unauthorized_is_a_recoverable_failure_without_leaking_the_token()
    {
        var clock = new SchedulerTestClock(Start);
        var metadata = new MetadataTokenHandler(expiresInSeconds: 3600);
        var provider = new MetadataSchedulerAccessTokenProvider(new SingleClientFactory(metadata), clock);
        var scheduler = new AlwaysUnauthorizedHandler();
        var client = new CloudSchedulerJobClient(
            new SingleClientFactory(scheduler), provider, Options());

        var failure = await Assert.ThrowsAsync<SchedulerUnavailableException>(
            () => client.GetAsync(CancellationToken.None));

        Assert.Equal(2, scheduler.Requests);
        Assert.DoesNotContain("token-1", failure.Message, StringComparison.Ordinal);
        Assert.DoesNotContain("token-2", failure.Message, StringComparison.Ordinal);
        Assert.DoesNotContain("Bearer", failure.Message, StringComparison.Ordinal);
    }

    private static SchedulerOptions Options() => new()
    {
        ProjectId = "futebol-atemporal-test",
        Location = "us-east1",
        JobName = "registration-openings",
        BaseUrl = "https://scheduler.test/",
    };

    private sealed class SingleClientFactory(HttpMessageHandler handler) : IHttpClientFactory
    {
        public HttpClient CreateClient(string name) => new(handler, disposeHandler: false);
    }

    private sealed class MetadataTokenHandler(int expiresInSeconds) : HttpMessageHandler
    {
        private int _requests;

        public int Requests => Volatile.Read(ref _requests);

        protected override Task<HttpResponseMessage> SendAsync(
            HttpRequestMessage request, CancellationToken cancellationToken)
        {
            var number = Interlocked.Increment(ref _requests);
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(
                    $"{{\"access_token\":\"token-{number}\",\"expires_in\":{expiresInSeconds},\"token_type\":\"Bearer\"}}",
                    Encoding.UTF8, "application/json"),
            });
        }
    }

    private abstract class SchedulerHandler : HttpMessageHandler
    {
        private int _requests;

        public int Requests => Volatile.Read(ref _requests);

        public List<string> Tokens { get; } = [];

        protected override Task<HttpResponseMessage> SendAsync(
            HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Interlocked.Increment(ref _requests);
            lock (Tokens)
            {
                Tokens.Add(request.Headers.Authorization?.Parameter ?? string.Empty);
            }

            return Task.FromResult(Respond());
        }

        protected abstract HttpResponseMessage Respond();

        protected static HttpResponseMessage Job()
            => new(HttpStatusCode.OK)
            {
                Content = new StringContent(
                    """{"name":"projects/futebol-atemporal-test/locations/us-east1/jobs/registration-openings","state":"ENABLED","schedule":"0 0 1 1 *"}""",
                    Encoding.UTF8, "application/json"),
            };

        protected static HttpResponseMessage Unauthorized()
            => new(HttpStatusCode.Unauthorized)
            {
                Content = new StringContent("""{"error":{"code":401}}""", Encoding.UTF8, "application/json"),
            };
    }

    private sealed class UnauthorizedOnceHandler : SchedulerHandler
    {
        protected override HttpResponseMessage Respond()
            => Requests == 1 ? Unauthorized() : Job();
    }

    private sealed class AlwaysUnauthorizedHandler : SchedulerHandler
    {
        protected override HttpResponseMessage Respond() => Unauthorized();
    }
}
