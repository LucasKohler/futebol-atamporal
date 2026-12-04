using FutebolAtemporal.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace FutebolAtemporal.Infrastructure.Persistence.PostgresMigrations
{
    /// <summary>team-colors: o time "Vermelho" passa a se chamar "Laranja". Só dados; o modelo não muda.</summary>
    [DbContext(typeof(PostgresAppDbContext))]
    [Migration("20261204120001_RenameRedTeamToOrange")]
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
