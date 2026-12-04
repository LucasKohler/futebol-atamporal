using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace FutebolAtemporal.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class CancellationFines : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "CancellationFineId",
                table: "PixCharges",
                type: "TEXT",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "CancellationFines",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "TEXT", nullable: false),
                    GroupId = table.Column<Guid>(type: "TEXT", nullable: false),
                    MatchId = table.Column<Guid>(type: "TEXT", nullable: false),
                    PlayerProfileId = table.Column<Guid>(type: "TEXT", nullable: false),
                    Amount = table.Column<decimal>(type: "TEXT", precision: 10, scale: 2, nullable: false),
                    Status = table.Column<string>(type: "TEXT", maxLength: 32, nullable: false),
                    PaymentSource = table.Column<string>(type: "TEXT", maxLength: 32, nullable: false),
                    LeftAt = table.Column<DateTimeOffset>(type: "TEXT", nullable: false),
                    DueAt = table.Column<DateTimeOffset>(type: "TEXT", nullable: false),
                    PaidAt = table.Column<DateTimeOffset>(type: "TEXT", nullable: true),
                    WaivedByUserId = table.Column<Guid>(type: "TEXT", nullable: true),
                    WaiverReason = table.Column<string>(type: "TEXT", maxLength: 500, nullable: true),
                    CreatedAt = table.Column<DateTimeOffset>(type: "TEXT", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "TEXT", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CancellationFines", x => x.Id);
                    table.ForeignKey(
                        name: "FK_CancellationFines_FootballGroups_GroupId",
                        column: x => x.GroupId,
                        principalTable: "FootballGroups",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_CancellationFines_Matches_MatchId",
                        column: x => x.MatchId,
                        principalTable: "Matches",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_CancellationFines_PlayerProfiles_PlayerProfileId",
                        column: x => x.PlayerProfileId,
                        principalTable: "PlayerProfiles",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_PixCharges_CancellationFineId_Status",
                table: "PixCharges",
                columns: new[] { "CancellationFineId", "Status" });

            migrationBuilder.CreateIndex(
                name: "IX_CancellationFines_GroupId_Status",
                table: "CancellationFines",
                columns: new[] { "GroupId", "Status" });

            migrationBuilder.CreateIndex(
                name: "IX_CancellationFines_MatchId_PlayerProfileId",
                table: "CancellationFines",
                columns: new[] { "MatchId", "PlayerProfileId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_CancellationFines_PlayerProfileId",
                table: "CancellationFines",
                column: "PlayerProfileId");

            migrationBuilder.AddForeignKey(
                name: "FK_PixCharges_CancellationFines_CancellationFineId",
                table: "PixCharges",
                column: "CancellationFineId",
                principalTable: "CancellationFines",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_PixCharges_CancellationFines_CancellationFineId",
                table: "PixCharges");

            migrationBuilder.DropTable(
                name: "CancellationFines");

            migrationBuilder.DropIndex(
                name: "IX_PixCharges_CancellationFineId_Status",
                table: "PixCharges");

            migrationBuilder.DropColumn(
                name: "CancellationFineId",
                table: "PixCharges");
        }
    }
}
