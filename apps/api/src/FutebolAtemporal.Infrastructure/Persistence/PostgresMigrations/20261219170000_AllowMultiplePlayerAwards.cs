using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace FutebolAtemporal.Infrastructure.Persistence.PostgresMigrations
{
    /// <summary>
    /// awards: permite mais de um vencedor por tipo de prêmio na mesma partida, trocando o índice
    /// único (MatchId, Type) por (MatchId, Type, PlayerProfileId), e adiciona CreatedAt aos prêmios
    /// para ordenação determinística; prêmios existentes recebem um timestamp neutro.
    /// </summary>
    public partial class AllowMultiplePlayerAwards : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_PlayerAwards_MatchId_Type",
                table: "PlayerAwards");

            migrationBuilder.CreateIndex(
                name: "IX_PlayerAwards_MatchId_Type_PlayerProfileId",
                table: "PlayerAwards",
                columns: new[] { "MatchId", "Type", "PlayerProfileId" },
                unique: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "CreatedAt",
                table: "PlayerAwards",
                type: "timestamp with time zone",
                nullable: false,
                defaultValue: new DateTimeOffset(2026, 12, 19, 17, 0, 0, TimeSpan.Zero));
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_PlayerAwards_MatchId_Type_PlayerProfileId",
                table: "PlayerAwards");

            // Rollback seguro: não recria unicidade em (MatchId, Type), pois já podem existir
            // múltiplos premiados na mesma categoria; o índice não único evita falha e descarte de dados.
            migrationBuilder.CreateIndex(
                name: "IX_PlayerAwards_MatchId_Type",
                table: "PlayerAwards",
                columns: new[] { "MatchId", "Type" },
                unique: false);

            migrationBuilder.DropColumn(
                name: "CreatedAt",
                table: "PlayerAwards");
        }
    }
}
