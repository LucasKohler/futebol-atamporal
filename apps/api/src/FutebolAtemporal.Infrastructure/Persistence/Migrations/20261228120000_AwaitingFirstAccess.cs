using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace FutebolAtemporal.Infrastructure.Persistence.Migrations
{
    /// <summary>
    /// primeiro-acesso-celular: marca as contas pré-criadas que ainda não fizeram o primeiro acesso.
    /// Só recebe a marca quem é jogador, nunca teve senha nem sessão e não é admin. Migração aditiva.
    /// </summary>
    public partial class AwaitingFirstAccess : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "AwaitingFirstAccess",
                table: "AspNetUsers",
                type: "INTEGER",
                nullable: false,
                defaultValue: false);

            migrationBuilder.Sql("""
                UPDATE "AspNetUsers" SET "AwaitingFirstAccess" = 1
                WHERE "PasswordHash" IS NULL
                  AND "Id" NOT IN (SELECT "UserId" FROM "UserSessions")
                  AND "Id" IN (SELECT "UserId" FROM "GroupMemberships")
                  AND "Id" NOT IN (SELECT "UserId" FROM "GroupMemberships" WHERE "Role" = 'Admin');
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // DropColumn recria a tabela no SQLite a partir do modelo da migração anterior, que aqui aponta para o
            // snapshot atual e traria a coluna de volta. O DROP COLUMN nativo não depende do modelo.
            migrationBuilder.Sql("""ALTER TABLE "AspNetUsers" DROP COLUMN "AwaitingFirstAccess";""");
        }
    }
}
