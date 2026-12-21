using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace FutebolAtemporal.Infrastructure.Persistence.PostgresMigrations
{
    /// <summary>
    /// goleiros: adiciona função principal do jogador (Line por padrão, goleiro exige aptidão),
    /// limite de goleiros por partida (4 por padrão), slot da inscrição (Line por padrão) e mantém
    /// os limites de linha; migração aditiva, sem alterar dados existentes.
    /// </summary>
    public partial class PlayerRolesAndGoalkeeperLimits : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "GoalkeeperLimit",
                table: "Matches",
                type: "integer",
                nullable: false,
                defaultValue: 4);

            migrationBuilder.AddColumn<string>(
                name: "PrimaryRole",
                table: "PlayerProfiles",
                type: "character varying(32)",
                maxLength: 32,
                nullable: false,
                defaultValue: "Line");

            migrationBuilder.AddColumn<string>(
                name: "Slot",
                table: "MatchRegistrations",
                type: "character varying(32)",
                maxLength: 32,
                nullable: false,
                defaultValue: "Line");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "Slot",
                table: "MatchRegistrations");

            migrationBuilder.DropColumn(
                name: "PrimaryRole",
                table: "PlayerProfiles");

            migrationBuilder.DropColumn(
                name: "GoalkeeperLimit",
                table: "Matches");
        }
    }
}
