using FutebolAtemporal.Api;
using FutebolAtemporal.Api.Controllers;
﻿using FutebolAtemporal.Domain.Exceptions;
using FutebolAtemporal.Infrastructure;
using FutebolAtemporal.Infrastructure.Notifications;
using FutebolAtemporal.Infrastructure.Persistence;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Serilog;

var builder = WebApplication.CreateBuilder(args);

var port = Environment.GetEnvironmentVariable("PORT");
if (!string.IsNullOrWhiteSpace(port))
{
    builder.WebHost.UseUrls($"http://0.0.0.0:{port}");
}

builder.Host.UseSerilog((ctx, cfg) => ApiLogging.Configure(cfg, ctx.Configuration));

var migrateOnly = args.Contains("--migrate-only", StringComparer.OrdinalIgnoreCase);
builder.Services.AddInfrastructure(builder.Configuration, builder.Environment, requireProductionDataProtectionCertificate: !migrateOnly);
// A web envia e recebe estados como texto ("RegistrationClosed", "Inactive", "Paid"); números seguem aceitos.
builder.Services.AddControllers()
    .AddJsonOptions(o => o.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter()));
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();
builder.Services.AddProblemDetails();
builder.Services.AddExceptionHandler<AppExceptionHandler>();
// Um limite só para todos, por instância: o IP do cliente chega por cabeçalho, que pode ser forjado chamando a
// API direto. Impede varrer números atrás de contas; ao bater no limite, a tela segue para a senha.
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.AddFixedWindowLimiter(AuthController.PhoneRateLimit, limiter =>
    {
        limiter.PermitLimit = 60;
        limiter.Window = TimeSpan.FromMinutes(1);
    });
});

var corsOrigins = builder.Configuration.GetSection("Cors:Origins").Get<string[]>()
    ?? ["http://localhost:3000"];

builder.Services.AddCors(options =>
{
    options.AddPolicy("WebApp", policy =>
        policy.WithOrigins(corsOrigins)
            .AllowAnyHeader()
            .AllowAnyMethod()
            .AllowCredentials());
});

builder.Services.AddHealthChecks()
    .AddDbContextCheck<AppDbContext>("database");

var app = builder.Build();

// Primeiro da fila: espera o push pedido pela requisição antes de encerrá-la. No Cloud Run a CPU quase para
// depois da resposta, então o envio em segundo plano poderia atrasar até alguém abrir o app.
var pushConfigured = app.Services.GetRequiredService<WebPushOptions>().IsConfigured;
if (pushConfigured)
{
    app.Use(async (http, next) =>
    {
        await next(http);
        await http.RequestServices.GetRequiredService<RequestedDispatch>().WaitAsync(RequestedDispatch.InteractiveLimit);
    });
}

app.UseSerilogRequestLogging();

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

app.UseExceptionHandler();
app.UseCors("WebApp");
app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();
app.MapControllers();
app.MapRegistrationOpeningsEndpoint();
app.MapGet("/health", () => Results.Ok(new { status = "ok" }));
app.MapHealthChecks("/health/ready");

var initializeOnStartup = app.Configuration.GetValue<bool?>("Database:InitializeOnStartup")
    ?? !app.Environment.IsProduction();

if (migrateOnly || initializeOnStartup)
{
    await app.InitializeDatabaseAsync();
    if (migrateOnly)
    {
        return;
    }
}
app.Run();

public partial class Program;

file sealed class AppExceptionHandler : IExceptionHandler
{
    private readonly IProblemDetailsService _problemDetails;

    public AppExceptionHandler(IProblemDetailsService problemDetails) => _problemDetails = problemDetails;

    public async ValueTask<bool> TryHandleAsync(HttpContext httpContext, Exception exception, CancellationToken cancellationToken)
    {
        var (status, title, code, extensions) = exception switch
        {
            ForbiddenException => (StatusCodes.Status403Forbidden, "Sem permissão", (string?)"forbidden", (IReadOnlyDictionary<string, object?>?)null),
            NotFoundException nf => (StatusCodes.Status404NotFound, "Não encontrado", nf.Code, (IReadOnlyDictionary<string, object?>?)null),
            ConflictException cf => (StatusCodes.Status409Conflict, "Conflito de estado", cf.Code, cf.Extensions),
            RegistrationWindowClosedException rw => (StatusCodes.Status422UnprocessableEntity, "Janela de inscrição fechada", rw.Code, rw.Extensions),
            UnprocessableEntityException ue => (StatusCodes.Status422UnprocessableEntity, "Entidade não processável", ue.Code, ue.Extensions),
            ServiceUnavailableException su => (StatusCodes.Status503ServiceUnavailable, "Serviço indisponível", su.Code, (IReadOnlyDictionary<string, object?>?)null),
            DomainException de => (StatusCodes.Status400BadRequest, "Regra de negócio", de.Code, de.Extensions),
            DbUpdateConcurrencyException => (StatusCodes.Status409Conflict, "Conflito de atualização", "live_version_conflict", (IReadOnlyDictionary<string, object?>?)null),
            _ => (0, null, null, null)
        };

        if (status == 0) return false;

        httpContext.Response.StatusCode = status;
        var ctx = new ProblemDetailsContext
        {
            HttpContext = httpContext,
            Exception = exception,
            ProblemDetails =
            {
                Title = title,
                // Não expõe a mensagem interna do EF em conflitos de concorrência.
                Detail = exception is DbUpdateConcurrencyException
                    ? "Os dados mudaram ao mesmo tempo. Atualize e tente de novo."
                    : exception.Message,
                Status = status
            }
        };
        if (!string.IsNullOrWhiteSpace(code))
            ctx.ProblemDetails.Extensions["code"] = code;
        if (extensions is not null)
        {
            foreach (var kv in extensions)
                ctx.ProblemDetails.Extensions[kv.Key] = kv.Value;
        }
        return await _problemDetails.TryWriteAsync(ctx);
    }
}
