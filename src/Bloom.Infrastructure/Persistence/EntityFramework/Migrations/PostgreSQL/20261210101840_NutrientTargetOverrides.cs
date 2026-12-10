using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Bloom.Infrastructure.Persistence.EntityFramework.Migrations.PostgreSQL
{
    /// <inheritdoc />
    public partial class NutrientTargetOverrides : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Every targets entry gets an empty list of own nutrient targets, so older rows read like new ones.
            migrationBuilder.Sql("""
                UPDATE "NutritionTargets" SET "History" = (
                    SELECT COALESCE(jsonb_agg(CASE WHEN el ? 'Nutrients' THEN el ELSE el || '{"Nutrients": []}'::jsonb END ORDER BY ord), '[]'::jsonb)
                    FROM jsonb_array_elements("History"::jsonb) WITH ORDINALITY AS t(el, ord));
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                UPDATE "NutritionTargets" SET "History" = (
                    SELECT COALESCE(jsonb_agg(el - 'Nutrients' ORDER BY ord), '[]'::jsonb)
                    FROM jsonb_array_elements("History"::jsonb) WITH ORDINALITY AS t(el, ord));
                """);
        }
    }
}
