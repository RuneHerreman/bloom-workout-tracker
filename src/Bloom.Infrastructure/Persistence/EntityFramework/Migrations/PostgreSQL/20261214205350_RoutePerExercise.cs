using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Bloom.Infrastructure.Persistence.EntityFramework.Migrations.PostgreSQL
{
    /// <inheritdoc />
    public partial class RoutePerExercise : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_ActivityRoutes_LoggedWorkoutId",
                table: "ActivityRoutes");

            migrationBuilder.AddColumn<int>(
                name: "ExerciseOrder",
                table: "ActivityRoutes",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            // Until now a workout's one route was built from its first exercise with a file: point it at that exercise.
            migrationBuilder.Sql("""
                UPDATE "ActivityRoutes" r
                SET "ExerciseOrder" = first."Order"
                FROM (
                    SELECT w."Id", MIN((e->>'Order')::int) AS "Order"
                    FROM "LoggedWorkouts" w, jsonb_array_elements(w."LoggedExercises") e
                    WHERE coalesce(e->>'GpxData', '') <> ''
                    GROUP BY w."Id"
                ) first
                WHERE first."Id" = r."LoggedWorkoutId";
                """);

            migrationBuilder.CreateIndex(
                name: "IX_ActivityRoutes_LoggedWorkoutId_ExerciseOrder",
                table: "ActivityRoutes",
                columns: new[] { "LoggedWorkoutId", "ExerciseOrder" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // One route per workout again: keep each workout's first.
            migrationBuilder.Sql("""
                DELETE FROM "ActivityRoutes" r
                USING "ActivityRoutes" o
                WHERE o."LoggedWorkoutId" = r."LoggedWorkoutId" AND o."ExerciseOrder" < r."ExerciseOrder";
                """);

            migrationBuilder.DropIndex(
                name: "IX_ActivityRoutes_LoggedWorkoutId_ExerciseOrder",
                table: "ActivityRoutes");

            migrationBuilder.DropColumn(
                name: "ExerciseOrder",
                table: "ActivityRoutes");

            migrationBuilder.CreateIndex(
                name: "IX_ActivityRoutes_LoggedWorkoutId",
                table: "ActivityRoutes",
                column: "LoggedWorkoutId",
                unique: true);
        }
    }
}
