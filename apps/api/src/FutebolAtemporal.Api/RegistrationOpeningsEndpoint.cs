using System.Security.Cryptography;
using System.Text;
using FutebolAtemporal.Infrastructure.Services;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Primitives;

namespace FutebolAtemporal.Api;

/// <summary>
/// deploy-custo-zero: POST interno que o Cloud Scheduler chama para executar o ciclo de aberturas dentro da
/// requisição. Fica fora dos caminhos reescritos na Vercel e não aceita cookie nem query string: a única
/// credencial é o cabeçalho dedicado, comparado em tempo constante com RegistrationSchedule:TriggerSecret.
/// </summary>
public static class RegistrationOpeningsEndpoint
{
    public const string Route = "/internal/registration-openings/run";
    public const string SecretHeader = "X-Registration-Schedule-Secret";
    public const string SecretConfigurationKey = "RegistrationSchedule:TriggerSecret";

    public static IEndpointRouteBuilder MapRegistrationOpeningsEndpoint(this IEndpointRouteBuilder app)
    {
        app.MapPost(Route, async (HttpContext http) => await HandleAsync(http));
        return app;
    }

    private static async Task<IResult> HandleAsync(HttpContext http)
    {
        // Sem segredo configurado a integração está desligada: nem confirma que a rota existe.
        var expected = http.RequestServices.GetRequiredService<IConfiguration>()[SecretConfigurationKey];
        if (string.IsNullOrWhiteSpace(expected)) return Results.NotFound();

        // Rejeita ausente, vazio, duplicado e qualquer tentativa por cookie ou query string. Nada da agenda
        // é acessado antes desta checagem.
        if (!HasSingleValidSecret(http.Request.Headers[SecretHeader], expected)) return Results.Unauthorized();

        // Escopo por execução (o da requisição): AppDbContext e cancelamento são os da chamada do Scheduler.
        // Uma falha de persistência sobe como falha recuperável e a retentativa grava o aviso uma única vez.
        var cycle = http.RequestServices.GetRequiredService<RegistrationScheduleCycle>();
        await cycle.RunOnceAsync(http.RequestAborted);
        return Results.NoContent();
    }

    /// <summary>Exige exatamente um valor, não vazio, de mesmo tamanho: comparação em tempo constante.</summary>
    private static bool HasSingleValidSecret(StringValues values, string expected)
    {
        if (values.Count != 1) return false;
        var provided = values[0];
        if (string.IsNullOrEmpty(provided)) return false;

        var providedBytes = Encoding.UTF8.GetBytes(provided);
        var expectedBytes = Encoding.UTF8.GetBytes(expected);
        return providedBytes.Length == expectedBytes.Length
            && CryptographicOperations.FixedTimeEquals(providedBytes, expectedBytes);
    }
}
