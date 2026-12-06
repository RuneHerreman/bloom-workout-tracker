using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Bloom.Infrastructure.Persistence.EntityFramework.Migrations.PostgreSQL
{
    /// <inheritdoc />
    public partial class WeeklyCheckIn : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "History",
                table: "NutritionTargets",
                type: "jsonb",
                nullable: true);

            // Targets set before #111 had no date: they apply from the start, so past days look as they did.
            migrationBuilder.Sql("""
                UPDATE "NutritionTargets"
                SET "History" = jsonb_build_array(jsonb_build_object(
                    'From', '0001-01-01', 'Kcal', "Kcal", 'ProteinG', "ProteinG", 'CarbsG', "CarbsG", 'FatG', "FatG"));
                """);

            migrationBuilder.DropColumn(
                name: "CarbsG",
                table: "NutritionTargets");

            migrationBuilder.DropColumn(
                name: "FatG",
                table: "NutritionTargets");

            migrationBuilder.DropColumn(
                name: "Kcal",
                table: "NutritionTargets");

            migrationBuilder.DropColumn(
                name: "ProteinG",
                table: "NutritionTargets");

            migrationBuilder.CreateTable(
                name: "CheckIns",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    UserId = table.Column<Guid>(type: "uuid", nullable: false),
                    WeekStart = table.Column<DateOnly>(type: "date", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    ExpenditureKcal = table.Column<int>(type: "integer", nullable: false),
                    PreviousKcal = table.Column<int>(type: "integer", nullable: true),
                    Kcal = table.Column<int>(type: "integer", nullable: false),
                    ProteinG = table.Column<int>(type: "integer", nullable: false),
                    CarbsG = table.Column<int>(type: "integer", nullable: false),
                    FatG = table.Column<int>(type: "integer", nullable: false),
                    FloorApplied = table.Column<bool>(type: "boolean", nullable: false),
                    Limited = table.Column<bool>(type: "boolean", nullable: false),
                    Status = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    ResolvedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CheckIns", x => x.Id);
                    table.ForeignKey(
                        name: "FK_CheckIns_Users_UserId",
                        column: x => x.UserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "NutritionGoals",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    UserId = table.Column<Guid>(type: "uuid", nullable: false),
                    Goal = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    RatePct = table.Column<decimal>(type: "numeric(4,2)", precision: 4, scale: 2, nullable: false),
                    ProteinPerKg = table.Column<decimal>(type: "numeric(3,1)", precision: 3, scale: 1, nullable: false),
                    Split = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    CheckInDay = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    GoalChangedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_NutritionGoals", x => x.Id);
                    table.ForeignKey(
                        name: "FK_NutritionGoals_Users_UserId",
                        column: x => x.UserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_CheckIns_UserId_WeekStart",
                table: "CheckIns",
                columns: new[] { "UserId", "WeekStart" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_NutritionGoals_UserId",
                table: "NutritionGoals",
                column: "UserId",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "CheckIns");

            migrationBuilder.DropTable(
                name: "NutritionGoals");

            migrationBuilder.AddColumn<int>(
                name: "CarbsG",
                table: "NutritionTargets",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "FatG",
                table: "NutritionTargets",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "Kcal",
                table: "NutritionTargets",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "ProteinG",
                table: "NutritionTargets",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            // Back to one set of targets: the latest.
            migrationBuilder.Sql("""
                UPDATE "NutritionTargets"
                SET "Kcal" = ("History" -> -1 ->> 'Kcal')::int,
                    "ProteinG" = ("History" -> -1 ->> 'ProteinG')::int,
                    "CarbsG" = ("History" -> -1 ->> 'CarbsG')::int,
                    "FatG" = ("History" -> -1 ->> 'FatG')::int
                WHERE jsonb_array_length("History") > 0;
                """);

            migrationBuilder.DropColumn(
                name: "History",
                table: "NutritionTargets");
        }
    }
}
