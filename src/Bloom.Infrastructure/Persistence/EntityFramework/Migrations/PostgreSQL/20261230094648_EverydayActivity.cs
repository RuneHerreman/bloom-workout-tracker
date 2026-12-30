using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Bloom.Infrastructure.Persistence.EntityFramework.Migrations.PostgreSQL
{
    /// <inheritdoc />
    public partial class EverydayActivity : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "Kind",
                table: "LoggedWorkouts",
                type: "character varying(16)",
                maxLength: 16,
                nullable: false,
                defaultValue: "Workout");

            migrationBuilder.AddColumn<string>(
                name: "EverydayAnswered",
                table: "ActivitySourceConnections",
                type: "character varying(100)",
                maxLength: 100,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "EverydayRules",
                table: "ActivitySourceConnections",
                type: "jsonb",
                nullable: false,
                defaultValueSql: "'[]'::jsonb");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "Kind",
                table: "LoggedWorkouts");

            migrationBuilder.DropColumn(
                name: "EverydayAnswered",
                table: "ActivitySourceConnections");

            migrationBuilder.DropColumn(
                name: "EverydayRules",
                table: "ActivitySourceConnections");
        }
    }
}
