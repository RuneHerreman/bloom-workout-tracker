using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Bloom.Infrastructure.Persistence.EntityFramework.Migrations.PostgreSQL
{
    /// <inheritdoc />
    public partial class FoodDayWithoutMeals : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // A day is one list now: entries lose the meal they were logged at. Their order (logging order) stays.
            migrationBuilder.Sql("""
                UPDATE "FoodDays"
                SET "Entries" = (SELECT jsonb_agg(e - 'Meal' ORDER BY ord) FROM jsonb_array_elements("Entries") WITH ORDINALITY AS t(e, ord))
                WHERE "Entries" IS NOT NULL AND jsonb_typeof("Entries") = 'array' AND jsonb_array_length("Entries") > 0;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // The meals aren't kept anywhere, so there is nothing to put back.
        }
    }
}
