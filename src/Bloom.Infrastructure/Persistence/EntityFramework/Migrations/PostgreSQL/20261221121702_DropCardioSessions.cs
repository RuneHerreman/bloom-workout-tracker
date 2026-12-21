using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Bloom.Infrastructure.Persistence.EntityFramework.Migrations.PostgreSQL
{
    /// <inheritdoc />
    public partial class DropCardioSessions : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // A program day is a template now: a cardio-session-only day goes, and the session link with it.
            migrationBuilder.Sql("""
                UPDATE "TrainingPrograms"
                SET "Days" = COALESCE((SELECT jsonb_agg(d - 'CardioSessionId' ORDER BY i)
                    FROM jsonb_array_elements("Days") WITH ORDINALITY AS t(d, i)
                    WHERE COALESCE(d->>'TemplateId', '') <> ''), '[]'::jsonb);
                """);

            migrationBuilder.DropTable(
                name: "CardioSessions");

            migrationBuilder.AddColumn<string>(
                name: "Discipline",
                table: "Exercises",
                type: "character varying(10)",
                maxLength: 10,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "Discipline",
                table: "Exercises");

            migrationBuilder.CreateTable(
                name: "CardioSessions",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    Date = table.Column<DateOnly>(type: "date", nullable: true),
                    Name = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false),
                    Sport = table.Column<int>(type: "integer", nullable: false),
                    UserId = table.Column<Guid>(type: "uuid", nullable: false),
                    Blocks = table.Column<string>(type: "jsonb", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CardioSessions", x => x.Id);
                    table.ForeignKey(
                        name: "FK_CardioSessions_Users_UserId",
                        column: x => x.UserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_CardioSessions_UserId_Date",
                table: "CardioSessions",
                columns: new[] { "UserId", "Date" });
        }
    }
}
