using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;

namespace FutebolAtemporal.Api.Tests;

/// <summary>payments-pix-ui: "Simular expiração" só existe no modo simulador; fora dele a rota responde 404.</summary>
public class PixSimulateExpireApiTests : IClassFixture<WebApplicationFactory<Program>>
{
    private const string AdminPhone = "11999999999";
    private readonly WebApplicationFactory<Program> _factory;

    public PixSimulateExpireApiTests(WebApplicationFactory<Program> factory) => _factory = factory;

    private WebApplicationFactory<Program> Factory(bool simulated) => _factory.WithWebHostBuilder(builder =>
    {
        builder.UseSetting("Database:UseSqlite", "true");
        builder.UseSetting("ConnectionStrings:Default", $"Data Source=pixexp-{Guid.NewGuid():N}.db");
        builder.UseSetting("Seed:AdminPhone", AdminPhone);
        builder.UseSetting("MercadoPago:UseSandboxSimulator", simulated ? "true" : "false");
        builder.UseSetting("MercadoPago:WebhookSecret", "whsec_futebol_test_secret_2026");
    });

    private static HttpClient Client(WebApplicationFactory<Program> f)
        => f.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });

    /// <summary>Mensalista com cobrança Pix pendente da mensalidade. Retorna (admin, mensalista, outro, chargeId).</summary>
    private static async Task<(HttpClient Admin, HttpClient Member, HttpClient Outsider, Guid ChargeId)> PendingChargeAsync(WebApplicationFactory<Program> f)
    {
        var admin = Client(f);
        var member = Client(f);
        var outsider = Client(f);

        var reg = await member.PostAsJsonAsync("/api/auth/register", new { phone = "11977771001", displayName = "Carlos Mensalista", password = TestAuth.Password });
        Assert.Equal(HttpStatusCode.OK, reg.StatusCode);
        var regJson = await reg.Content.ReadFromJsonAsync<JsonElement>();
        var profileId = regJson.GetProperty("playerProfileId").GetGuid();
        var groupId = regJson.GetProperty("memberships")[0].GetProperty("groupId").GetGuid();
        Assert.Equal(HttpStatusCode.OK, (await outsider.PostAsJsonAsync("/api/auth/register", new { phone = "11977771002", displayName = "Outro Jogador", password = TestAuth.Password })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await TestAuth.LoginAsync(admin, AdminPhone)).StatusCode);

        Assert.Equal(HttpStatusCode.OK, (await admin.PostAsJsonAsync($"/api/groups/{groupId}/memberships", new { playerProfileId = profileId })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await admin.PostAsJsonAsync($"/api/groups/{groupId}/memberships/periods", new { year = 2026, month = 11 })).StatusCode);

        var myPay = await (await member.GetAsync($"/api/groups/{groupId}/my-payments")).Content.ReadFromJsonAsync<JsonElement>();
        var paymentId = myPay.GetProperty("memberships")[0].GetProperty("paymentId").GetGuid();
        var pix = await member.PostAsync($"/api/payments/mensalidades/{paymentId}/pix", null);
        Assert.Equal(HttpStatusCode.OK, pix.StatusCode);
        var charge = await pix.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("Pending", charge.GetProperty("status").GetString());
        return (admin, member, outsider, charge.GetProperty("id").GetGuid());
    }

    [Fact]
    public async Task Admin_expires_pending_charge_in_simulator_and_member_sees_it_expired()
    {
        var f = Factory(simulated: true);
        var (admin, member, outsider, chargeId) = await PendingChargeAsync(f);

        // Mesma guarda do simulate-approve: dono e demais membros comuns recebem proibido.
        Assert.Equal(HttpStatusCode.Forbidden, (await member.PostAsync($"/api/payments/pix/{chargeId}/simulate-expire", null)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await outsider.PostAsync($"/api/payments/pix/{chargeId}/simulate-expire", null)).StatusCode);

        var resp = await admin.PostAsync($"/api/payments/pix/{chargeId}/simulate-expire", null);
        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        var result = await resp.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("Expired", result.GetProperty("charge").GetProperty("status").GetString());

        var polled = await (await member.GetAsync($"/api/payments/pix/{chargeId}")).Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("Expired", polled.GetProperty("status").GetString());
        Assert.NotEqual("Paid", polled.GetProperty("obligationStatus").GetString());
    }

    [Fact]
    public async Task Common_member_cannot_expire_own_charge()
    {
        var f = Factory(simulated: true);
        var (_, member, _, chargeId) = await PendingChargeAsync(f);

        var resp = await member.PostAsync($"/api/payments/pix/{chargeId}/simulate-expire", null);
        Assert.Equal(HttpStatusCode.Forbidden, resp.StatusCode);

        var polled = await (await member.GetAsync($"/api/payments/pix/{chargeId}")).Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("Pending", polled.GetProperty("status").GetString());
    }

    [Fact]
    public async Task Admin_can_expire_any_simulated_charge()
    {
        var f = Factory(simulated: true);
        var (admin, _, _, chargeId) = await PendingChargeAsync(f);
        Assert.Equal(HttpStatusCode.OK, (await admin.PostAsync($"/api/payments/pix/{chargeId}/simulate-expire", null)).StatusCode);
    }

    [Fact]
    public async Task Route_is_not_found_outside_simulator()
    {
        var f = Factory(simulated: false);
        var member = Client(f);
        Assert.Equal(HttpStatusCode.OK, (await member.PostAsJsonAsync("/api/auth/register", new { phone = "11977771003", displayName = "Sem Simulador", password = TestAuth.Password })).StatusCode);

        var resp = await member.PostAsync($"/api/payments/pix/{Guid.NewGuid()}/simulate-expire", null);
        Assert.Equal(HttpStatusCode.NotFound, resp.StatusCode);
    }
}
