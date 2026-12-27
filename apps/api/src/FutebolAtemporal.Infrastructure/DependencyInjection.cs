using FutebolAtemporal.Application.Notifications;
using FutebolAtemporal.Infrastructure.Notifications;
using FutebolAtemporal.Application.Payments;
using FutebolAtemporal.Infrastructure.MercadoPago;
using FutebolAtemporal.Application.Abstractions;
using FutebolAtemporal.Domain.Entities;
using FutebolAtemporal.Domain.Enums;
using FutebolAtemporal.Domain.Services;
using FutebolAtemporal.Infrastructure.Identity;
using FutebolAtemporal.Infrastructure.Persistence;
using FutebolAtemporal.Infrastructure.Services;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace FutebolAtemporal.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddInfrastructure(
        this IServiceCollection services,
        IConfiguration configuration,
        IHostEnvironment? environment = null,
        bool requireProductionDataProtectionCertificate = true)
    {
        var useSqlite = configuration.GetValue("Database:UseSqlite", false);
        var connectionString = configuration.GetConnectionString("Default")
            ?? "Host=localhost;Port=5432;Database=futebol_atemporal;Username=futebol;Password=futebol";

        if (useSqlite)
            services.AddDbContext<AppDbContext>(options => options.UseSqlite(connectionString));
        else
            services.AddDbContext<AppDbContext, PostgresAppDbContext>(options => options.UseNpgsql(ForNeon(connectionString)));

        DataProtectionConfiguration.AddSharedDataProtection(
            services, configuration, environment, requireProductionDataProtectionCertificate);

        services
            .AddIdentity<ApplicationUser, IdentityRole<Guid>>(options =>
            {
                options.Password.RequiredLength = 8;
                options.Password.RequireDigit = true;
                options.Password.RequireUppercase = true;
                options.Password.RequireLowercase = true;
                options.Password.RequireNonAlphanumeric = false;
                options.User.RequireUniqueEmail = false;
                // Decisão do Lucas: bloqueio após 5 tentativas erradas, por 5 minutos.
                options.Lockout.AllowedForNewUsers = true;
                options.Lockout.MaxFailedAccessAttempts = 5;
                options.Lockout.DefaultLockoutTimeSpan = TimeSpan.FromMinutes(5);
            })
            .AddEntityFrameworkStores<AppDbContext>()
            .AddDefaultTokenProviders();

        services.ConfigureApplicationCookie(options =>
        {
            options.Cookie.Name = "fa_auth";
            options.Cookie.HttpOnly = true;
            options.Cookie.SecurePolicy = CookieSecurePolicy.SameAsRequest;
            options.Cookie.SameSite = SameSiteMode.Lax;
            // Sem renovação: só login/cadastro/setup/recuperação emitem fa_auth (fluxos sob o authLock do app).
            // Uma resposta comum atrasada não pode reinstalar a sessão de outra conta.
            options.SlidingExpiration = false;
            options.ExpireTimeSpan = TimeSpan.FromDays(28);
            // Sessão no servidor (fa_sid) + carimbo de segurança conferidos a cada requisição, sem renovar o cookie.
            // Substitui o SecurityStampValidator do Identity, que renovaria o cookie a cada validação.
            options.Events.OnSigningIn = SessionCookieEvents.OnSigningIn;
            options.Events.OnValidatePrincipal = SessionCookieEvents.OnValidatePrincipal;
            options.Events.OnRedirectToLogin = ctx =>
            {
                ctx.Response.StatusCode = StatusCodes.Status401Unauthorized;
                return Task.CompletedTask;
            };
            options.Events.OnRedirectToAccessDenied = ctx =>
            {
                ctx.Response.StatusCode = StatusCodes.Status403Forbidden;
                return Task.CompletedTask;
            };
        });

        // Formato de cookie versionado: o ticket v2 é cifrado com outro propósito do Data Protection.
        // Uma versão antiga do app (rollback ou réplica antiga com as mesmas chaves) não consegue ler um
        // cookie v2 — portanto não aceita um fa_sid que a versão nova revogou. E a versão nova não lê
        // cookies v1 (sem fa_sid). Ver SessionCookieEvents.TicketPurpose.
        services.AddOptions<CookieAuthenticationOptions>(IdentityConstants.ApplicationScheme)
            .Configure<IDataProtectionProvider, IHostEnvironment>((options, dataProtection, env) =>
            {
                options.TicketDataFormat = new TicketDataFormat(dataProtection.CreateProtector(SessionCookieEvents.TicketPurpose));
                if (env.IsProduction())
                {
                    options.Cookie.SecurePolicy = CookieSecurePolicy.Always;
                }
                var sameSite = configuration["Auth:CookieSameSite"];
                if (!string.IsNullOrWhiteSpace(sameSite) && Enum.TryParse<SameSiteMode>(sameSite, ignoreCase: true, out var parsedSameSite))
                {
                    options.Cookie.SameSite = parsedSameSite;
                }
            });

        services.AddHttpContextAccessor();
        services.AddScoped<IAuthService, AuthService>();
        services.AddScoped<IGroupQueryService, GroupQueryService>();
        services.AddSingleton(TimeProvider.System);
        services.AddScoped<Application.Matches.IMatchService, MatchService>();
        services.AddScoped<Application.Matches.IRegistrationService, RegistrationService>();
        services.AddScoped<Application.Matches.IRegistrationScheduleService, RegistrationScheduleService>();
        services.AddScoped<IRegistrationScheduleProjection, RegistrationScheduleProjection>();
        // deploy-custo-zero 2.3: cliente do job único do Cloud Scheduler. A credencial vem da identidade
        // padrão da API (metadados do Cloud Run); o HTTP é resolvido pelo IHttpClientFactory e o seam do
        // token é substituível no DI. Nenhum segredo do gatilho é usado nas chamadas ao Scheduler.
        services.AddSingleton(SchedulerOptions.FromConfiguration(configuration));
        services.AddHttpClient(CloudSchedulerJobClient.HttpClientName, client =>
            {
                client.Timeout = TimeSpan.FromSeconds(10);
            })
            .RemoveAllLoggers();
        services.AddSingleton<ISchedulerAccessTokenProvider, MetadataSchedulerAccessTokenProvider>();
        services.AddSingleton<CloudSchedulerJobClient>();
        services.AddScoped<IRegistrationScheduleSchedulerSynchronizer, RegistrationScheduleSchedulerSynchronizer>();
        services.AddScoped<RegistrationScheduleCycle>();
        services.AddHostedService<RegistrationScheduleWorker>();
        services.AddScoped<Application.Memberships.IMembershipService, MembershipService>();
        services.AddScoped<Application.Draws.IDrawService, DrawService>();
        services.AddScoped<Application.Results.IResultService, ResultService>();
        services.AddScoped<Application.Results.IStatsService, StatsService>();
        services.AddScoped<Application.Results.IRoundResultService, RoundResultService>();

        services.AddScoped<IPixPaymentService, PixPaymentService>();
        services.AddSingleton<SimulatedMercadoPagoStore>();
        // Valida o bundle de credenciais na inicialização: um MercadoPago__CredentialsJson
        // inválido ou incompleto impede a subida do host em vez de cair silenciosamente
        // na configuração legada. Sem bundle, os bindings existentes são preservados.
        var mercadoPagoOptions = MercadoPagoOptions.Resolve(configuration, environment);
        services.AddSingleton(mercadoPagoOptions);

        services.AddHttpClient<MercadoPagoHttpClient>((sp, client) =>
        {
            var opts = sp.GetRequiredService<MercadoPagoOptions>();
            client.BaseAddress = new Uri(opts.ApiBaseUrl);
            client.Timeout = TimeSpan.FromSeconds(15);
        });

        services.AddScoped<SimulatedMercadoPagoClient>();

        services.AddSingleton(sp => WebPushOptions.Resolve(
            sp.GetRequiredService<IConfiguration>(),
            sp.GetRequiredService<IHostEnvironment>(),
            sp.GetService<ILoggerFactory>()?.CreateLogger("WebPush")));
        services.AddSingleton<SimulatedWebPushStore>();
        services.AddSingleton<NotificationWakeupSignal>();
        services.AddScoped<RequestedDispatch>();
        services.AddHttpClient<LiveWebPushSender>(client =>
        {
            client.Timeout = TimeSpan.FromSeconds(10);
        }).ConfigurePrimaryHttpMessageHandler(() => WebPushTransport.CreateHandler(System.Net.Dns.GetHostAddressesAsync))
        // A URL da inscrição identifica o aparelho (RFC 8030 §8.3): não registrar requisições do cliente de push.
        .RemoveAllLoggers();
        services.AddScoped<SimulatedWebPushSender>();
        services.AddScoped<IWebPushSender>(sp =>
        {
            var opts = sp.GetRequiredService<WebPushOptions>();
            return opts.Mode == WebPushMode.Live
                ? sp.GetRequiredService<LiveWebPushSender>()
                : sp.GetRequiredService<SimulatedWebPushSender>();
        });
        services.AddScoped<NotificationService>();
        services.AddScoped<INotificationService>(sp => sp.GetRequiredService<NotificationService>());
        services.AddScoped<INotificationTriggerService>(sp => sp.GetRequiredService<NotificationService>());
        services.AddSingleton<INotificationDispatchRunner, NotificationDispatchRunner>();
        services.AddScoped<UserSessionCleanup>();
        services.AddHostedService<NotificationDispatcher>();
        services.AddScoped<IMercadoPagoClient>(sp =>
        {
            var opts = sp.GetRequiredService<MercadoPagoOptions>();
            return opts.ShouldUseSimulator
                ? sp.GetRequiredService<SimulatedMercadoPagoClient>()
                : sp.GetRequiredService<MercadoPagoHttpClient>();
        });
        services.AddScoped<ISimulatedMercadoPagoControl>(sp => sp.GetRequiredService<SimulatedMercadoPagoClient>());

        return services;
    }

    public static async Task InitializeDatabaseAsync(this IHost host)
    {
        using var scope = host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var userManager = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
        var configuration = scope.ServiceProvider.GetRequiredService<IConfiguration>();
        var env = scope.ServiceProvider.GetRequiredService<IHostEnvironment>();
        var logger = scope.ServiceProvider.GetRequiredService<ILoggerFactory>().CreateLogger("DbInit");

        var configuredAdminPhone = configuration["Seed:AdminPhone"];
        if (env.IsProduction() && string.IsNullOrWhiteSpace(configuredAdminPhone))
            throw new InvalidOperationException("Seed:AdminPhone é obrigatório em Production.");

        if (!PhoneNormalizer.TryNormalize(configuredAdminPhone ?? "11999999999", out var adminPhone, out var phoneError))
            throw new InvalidOperationException($"Seed:AdminPhone inválido: {phoneError}");

        await db.Database.MigrateAsync();

        var seedGroupId = Guid.Parse("11111111-1111-1111-1111-111111111111");
        var seedAdminId = Guid.Parse("22222222-2222-2222-2222-222222222222");
        var seedProfileId = Guid.Parse("33333333-3333-3333-3333-333333333333");

        if (!await db.FootballGroups.AnyAsync(g => g.Id == seedGroupId) && !await db.FootballGroups.AnyAsync())
        {
            db.FootballGroups.Add(new FootballGroup
            {
                Id = seedGroupId,
                Name = "Futebol Atemporal",
                Slug = "futebol-atemporal",
                TimeZoneId = "America/Sao_Paulo",
                SettingsJson = """{"defaultPlayerLimit":14,"teamCount":2,"defaultMonthlyFee":150}"""
            });
            await db.SaveChangesAsync();
            logger.LogInformation("Seeded default football group {GroupId}", seedGroupId);
        }

        var admin = await userManager.FindByIdAsync(seedAdminId.ToString())
            ?? await userManager.FindByNameAsync(adminPhone);

        if (admin is null)
        {
            var legacyEmail = configuration["Seed:AdminEmail"] ?? "admin@futebolatemporal.local";
            admin = await userManager.FindByEmailAsync(legacyEmail);
        }

        if (admin is null)
            admin = await db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == seedAdminId);

        if (admin is not null && db.Entry(admin).State == EntityState.Detached)
            db.Attach(admin);

        if (admin is null)
        {
            admin = new ApplicationUser
            {
                Id = seedAdminId,
                UserName = adminPhone,
                PhoneNumber = adminPhone,
                PhoneNumberConfirmed = true,
                DisplayName = "Administrador",
                IsActive = true
            };
            var created = await userManager.CreateAsync(admin);
            if (!created.Succeeded)
            {
                admin = await userManager.FindByIdAsync(seedAdminId.ToString())
                    ?? await userManager.FindByNameAsync(adminPhone);
                if (admin is null)
                    throw new InvalidOperationException(string.Join("; ", created.Errors.Select(e => e.Description)));
                logger.LogInformation("Admin already existed; reused {UserId}", admin.Id);
            }
            else
            {
                // O número do admin é identificador sensível: o log de criação não o ecoa.
                logger.LogInformation("Seeded admin user {UserId}", admin.Id);
            }
        }

        if (!string.Equals(admin.UserName, adminPhone, StringComparison.Ordinal)
            || !string.Equals(admin.PhoneNumber, adminPhone, StringComparison.Ordinal)
            || admin.Email is not null)
        {
            admin.UserName = adminPhone;
            admin.NormalizedUserName = userManager.NormalizeName(adminPhone);
            admin.PhoneNumber = adminPhone;
            admin.PhoneNumberConfirmed = true;
            admin.Email = null;
            admin.NormalizedEmail = null;
            var updated = await userManager.UpdateAsync(admin);
            if (!updated.Succeeded)
                throw new InvalidOperationException(string.Join("; ", updated.Errors.Select(e => e.Description)));
            logger.LogInformation("Migrated admin login to the configured phone number.");
        }

        var profile = await db.PlayerProfiles.FirstOrDefaultAsync(p => p.UserId == admin.Id)
            ?? await db.PlayerProfiles.FirstOrDefaultAsync(p => p.Id == seedProfileId);
        if (profile is null)
        {
            db.PlayerProfiles.Add(new PlayerProfile
            {
                Id = seedProfileId,
                UserId = admin.Id,
                Phone = adminPhone,
                SkillRating = 7.5m
            });
        }
        else
        {
            profile.Phone = adminPhone;
        }

        var group = await db.FootballGroups.OrderBy(g => g.Id).FirstAsync();
        var membership = await db.GroupMemberships
            .FirstOrDefaultAsync(m => m.GroupId == group.Id && m.UserId == admin.Id);
        if (membership is null)
        {
            db.GroupMemberships.Add(new GroupMembership
            {
                Id = Guid.NewGuid(),
                GroupId = group.Id,
                UserId = admin.Id,
                Role = GroupRole.Admin,
                Status = MembershipStatus.Active
            });
        }
        else
        {
            membership.Role = GroupRole.Admin;
            membership.Status = MembershipStatus.Active;
        }

        await db.SaveChangesAsync();
        if (!await userManager.GetLockoutEnabledAsync(admin))
            await userManager.SetLockoutEnabledAsync(admin, true);
        if (!await userManager.HasPasswordAsync(admin))
            logger.LogInformation("Admin ainda sem senha: crie-a uma vez em POST /api/auth/admin-setup com o código de configuração.");
    }

    /// <summary>
    /// Ajustes para a API que fica ligada enquanto o Neon dorme (5 min sem consulta). A conexão ociosa sai do pool
    /// antes disso, para a consulta seguinte não herdar uma conexão que o banco já derrubou. Sem a tentativa de
    /// Kerberos, que o Neon não usa e cuja biblioteca não existe na imagem Alpine.
    /// Só concatena, sem interpretar: o build da imagem gera o modelo do EF com a conexão do SQLite no lugar.
    /// </summary>
    private static string ForNeon(string connectionString) =>
        connectionString + ";Connection Idle Lifetime=60;GSS Encryption Mode=Disable";
}
