namespace FutebolAtemporal.Domain.Entities;

/// <summary>
/// deploy-custo-zero: pendência da reconciliação do job único do Cloud Scheduler. Vive fora do
/// <see cref="GroupSettings"/>s das configurações dos grupos: marcar ou limpar a pendência não pode
/// reescrever a agenda nem as preferências (Pix, multa, promoção) que outra requisição acabou de gravar.
/// A linha é única por instalação (o job também é único) e nasce com as migrações, inclusive para bancos
/// que já tinham a pendência gravada no JSON das configurações.
/// </summary>
public sealed class RegistrationScheduleSyncState
{
    /// <summary>Chave fixa da instalação: só existe uma linha, sem depender de identidade gerada.</summary>
    public const int SingletonId = 1;

    public int Id { get; set; } = SingletonId;

    /// <summary>Verdadeiro enquanto a última confirmação externa (ou a última tentativa) não concluiu.</summary>
    public bool Pending { get; set; }

    /// <summary>Código estável exposto no contrato; nunca carrega detalhes ou credenciais do provedor.</summary>
    public string? Code { get; set; }

    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
}
