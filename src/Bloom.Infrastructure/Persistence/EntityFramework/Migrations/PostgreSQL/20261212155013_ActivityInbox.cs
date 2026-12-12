using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Bloom.Infrastructure.Persistence.EntityFramework.Migrations.PostgreSQL
{
    /// <inheritdoc />
    public partial class ActivityInbox : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "ExerciseCategoryRules",
                table: "GoogleHealthConnections",
                type: "character varying(100)",
                maxLength: 100,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<int>(
                name: "ExerciseMinMinutes",
                table: "GoogleHealthConnections",
                type: "integer",
                nullable: false,
                defaultValue: 20);

            migrationBuilder.AddColumn<string>(
                name: "ExerciseMode",
                table: "GoogleHealthConnections",
                type: "character varying(16)",
                maxLength: 16,
                nullable: false,
                defaultValue: "Inbox");

            migrationBuilder.CreateTable(
                name: "InboxActivities",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    UserId = table.Column<Guid>(type: "uuid", nullable: false),
                    Source = table.Column<string>(type: "character varying(50)", maxLength: 50, nullable: false),
                    ActivityId = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    Name = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    Exercise = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false),
                    Category = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    StartedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    ElapsedSeconds = table.Column<int>(type: "integer", nullable: false),
                    MovingSeconds = table.Column<int>(type: "integer", nullable: false),
                    DistanceMeters = table.Column<double>(type: "double precision", nullable: false),
                    AvgHeartRate = table.Column<int>(type: "integer", nullable: true),
                    Kcal = table.Column<int>(type: "integer", nullable: true),
                    Status = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    LoggedWorkoutId = table.Column<Guid>(type: "uuid", nullable: true),
                    CreatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_InboxActivities", x => x.Id);
                    table.ForeignKey(
                        name: "FK_InboxActivities_Users_UserId",
                        column: x => x.UserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_InboxActivities_UserId_Source_ActivityId",
                table: "InboxActivities",
                columns: new[] { "UserId", "Source", "ActivityId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_InboxActivities_UserId_Status",
                table: "InboxActivities",
                columns: new[] { "UserId", "Status" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "InboxActivities");

            migrationBuilder.DropColumn(
                name: "ExerciseCategoryRules",
                table: "GoogleHealthConnections");

            migrationBuilder.DropColumn(
                name: "ExerciseMinMinutes",
                table: "GoogleHealthConnections");

            migrationBuilder.DropColumn(
                name: "ExerciseMode",
                table: "GoogleHealthConnections");
        }
    }
}
