using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Bloom.Infrastructure.Persistence.EntityFramework.Migrations.PostgreSQL
{
    /// <summary>
    /// Every target muscle says whether it's main (#298). Existing exercises: the first listed is main;
    /// the seeder then sets the catalog's own main muscles.
    /// </summary>
    public partial class MainMuscles : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                UPDATE "Exercises" SET "TargetMuscles" = (
                    SELECT COALESCE(jsonb_agg(m || jsonb_build_object('IsMain', i = 1) ORDER BY i), '[]'::jsonb)
                    FROM jsonb_array_elements("TargetMuscles") WITH ORDINALITY AS t(m, i))
                WHERE "TargetMuscles" IS NOT NULL;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                UPDATE "Exercises" SET "TargetMuscles" = (
                    SELECT COALESCE(jsonb_agg(m - 'IsMain' ORDER BY i), '[]'::jsonb)
                    FROM jsonb_array_elements("TargetMuscles") WITH ORDINALITY AS t(m, i))
                WHERE "TargetMuscles" IS NOT NULL;
                """);
        }
    }
}
