using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace FutebolAtemporal.Infrastructure.Persistence.PostgresMigrations
{
    /// <summary>team-colors: o time "Vermelho" passa a se chamar "Laranja". Só dados; o modelo não muda.</summary>
    public partial class RenameRedTeamToOrange : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("UPDATE \"MatchTeams\" SET \"Name\" = 'Laranja' WHERE \"Name\" = 'Vermelho';");
        }

        /// <inheritdoc />
        /// <remarks>Não reverte: depois da migração não dá para distinguir Laranja antigo de novo.</remarks>
        protected override void Down(MigrationBuilder migrationBuilder)
        {
        }
    }
}
