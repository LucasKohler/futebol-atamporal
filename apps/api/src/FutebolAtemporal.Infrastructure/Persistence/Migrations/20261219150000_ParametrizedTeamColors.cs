using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace FutebolAtemporal.Infrastructure.Persistence.Migrations
{
    /// <summary>
    /// team-colors: cor literal do time no catálogo, aditiva. Sorteios antigos ficam com Color nulo e
    /// continuam sendo lidos pelo nome histórico; nenhum dado existente é alterado.
    /// </summary>
    public partial class ParametrizedTeamColors : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "Color",
                table: "MatchTeams",
                type: "TEXT",
                maxLength: 30,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "Color",
                table: "MatchTeams");
        }
    }
}
