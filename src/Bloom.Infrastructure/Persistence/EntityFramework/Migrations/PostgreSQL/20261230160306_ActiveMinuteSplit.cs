using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Bloom.Infrastructure.Persistence.EntityFramework.Migrations.PostgreSQL
{
    /// <inheritdoc />
    public partial class ActiveMinuteSplit : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "LightMinutes",
                table: "DailyActivities",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "VigorousMinutes",
                table: "DailyActivities",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "ActiveMinutesBackfilled",
                table: "ActivitySourceConnections",
                type: "boolean",
                nullable: false,
                defaultValue: false);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "LightMinutes",
                table: "DailyActivities");

            migrationBuilder.DropColumn(
                name: "VigorousMinutes",
                table: "DailyActivities");

            migrationBuilder.DropColumn(
                name: "ActiveMinutesBackfilled",
                table: "ActivitySourceConnections");
        }
    }
}
