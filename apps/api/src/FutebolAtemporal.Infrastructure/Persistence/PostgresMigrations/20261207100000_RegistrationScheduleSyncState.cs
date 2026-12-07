using System;
using FutebolAtemporal.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace FutebolAtemporal.Infrastructure.Persistence.PostgresMigrations
{
    /// <summary>
    /// deploy-custo-zero: a pendência de sincronização do job do Cloud Scheduler sai do SettingsJson dos
    /// grupos e ganha um registro próprio por instalação. Marcar/limpar a pendência deixa de reescrever a
    /// agenda e as preferências (Pix, multa, promoção) de todos os grupos, e a linha única não depende de
    /// identidade gerada. O estado antigo é importado abaixo, sem exigir JSON válido.
    ///
    /// O modelo alvo está no Designer desta migração (<c>BuildTargetModel</c>), derivado do snapshot do
    /// contexto (<c>PostgresAppDbContextModelSnapshot</c>) como nas migrações anteriores.
    /// </summary>
    [DbContext(typeof(PostgresAppDbContext))]
    [Migration("20261207100000_RegistrationScheduleSyncState")]
    public partial class RegistrationScheduleSyncState : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "RegistrationScheduleSyncStates",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false),
                    Pending = table.Column<bool>(type: "boolean", nullable: false),
                    Code = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: true),
                    Generation = table.Column<long>(type: "bigint", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_RegistrationScheduleSyncStates", x => x.Id);
                });

            // Compatibilidade com bancos existentes: a pendência que versões anteriores gravavam em
            // SettingsJson ({"SchedulerSync":{"Pending":true,...}}, ou camelCase) passa a existir no
            // registro próprio. LIKE evita depender de JSON válido em configurações antigas.
            migrationBuilder.Sql(
                """
                INSERT INTO "RegistrationScheduleSyncStates" ("Id", "Pending", "Code", "Generation", "UpdatedAt")
                SELECT 1, TRUE, 'scheduler_sync_failed', 1, now()
                WHERE NOT EXISTS (SELECT 1 FROM "RegistrationScheduleSyncStates")
                  AND EXISTS (
                      SELECT 1 FROM "FootballGroups"
                      WHERE ("SettingsJson" LIKE '%"SchedulerSync"%'
                             AND "SettingsJson" LIKE '%"Pending":true%')
                         OR ("SettingsJson" LIKE '%"schedulerSync"%'
                             AND "SettingsJson" LIKE '%"pending":true%'));
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "RegistrationScheduleSyncStates");
        }
    }
}
