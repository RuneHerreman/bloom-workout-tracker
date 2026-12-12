using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Bloom.Infrastructure.Persistence.EntityFramework.Migrations.PostgreSQL
{
    /// <summary>
    /// One workout per imported activity and user. Two imports that ran at once (the on-load sync and "Import history")
    /// could both save the same activity, so existing copies are removed first: per activity the one with a route is kept,
    /// else the oldest. Routes of the removed copies go with them (cascade).
    /// </summary>
    public partial class UniqueWorkoutExternalId : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                WITH ranked AS (
                    SELECT w."Id", row_number() OVER (
                               PARTITION BY w."UserId", w."ExternalId"
                               ORDER BY (r."LoggedWorkoutId" IS NULL), w."Id") AS n
                    FROM "LoggedWorkouts" w
                    LEFT JOIN "ActivityRoutes" r ON r."LoggedWorkoutId" = w."Id"
                    WHERE w."ExternalId" IS NOT NULL)
                DELETE FROM "LoggedWorkouts" WHERE "Id" IN (SELECT "Id" FROM ranked WHERE n > 1);
                """);

            migrationBuilder.CreateIndex(
                name: "IX_LoggedWorkouts_UserId_ExternalId",
                table: "LoggedWorkouts",
                columns: new[] { "UserId", "ExternalId" },
                unique: true,
                filter: "\"ExternalId\" IS NOT NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_LoggedWorkouts_UserId_ExternalId",
                table: "LoggedWorkouts");
        }
    }
}
