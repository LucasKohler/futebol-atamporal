using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace FutebolAtemporal.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class RegistrationSchedule : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "CasualOpenNotifiedAt",
                table: "Matches",
                type: "TEXT",
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "MonthlyOpenNotifiedAt",
                table: "Matches",
                type: "TEXT",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ScheduleLocalDate",
                table: "Matches",
                type: "TEXT",
                maxLength: 10,
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Matches_GroupId_ScheduleLocalDate",
                table: "Matches",
                columns: new[] { "GroupId", "ScheduleLocalDate" },
                unique: true,
                filter: "\"ScheduleLocalDate\" IS NOT NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Matches_GroupId_ScheduleLocalDate",
                table: "Matches");

            migrationBuilder.DropColumn(
                name: "CasualOpenNotifiedAt",
                table: "Matches");

            migrationBuilder.DropColumn(
                name: "MonthlyOpenNotifiedAt",
                table: "Matches");

            migrationBuilder.DropColumn(
                name: "ScheduleLocalDate",
                table: "Matches");
        }
    }
}
