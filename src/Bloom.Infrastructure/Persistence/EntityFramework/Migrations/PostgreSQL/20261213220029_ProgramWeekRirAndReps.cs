using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Bloom.Infrastructure.Persistence.EntityFramework.Migrations.PostgreSQL
{
    /// <inheritdoc />
    public partial class ProgramWeekRirAndReps : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // A week now sets one RIR (null keeps the template's) and shifts reps; the old relative RIR has no fixed value to become.
            migrationBuilder.Sql("""
                UPDATE "TrainingPrograms" SET "Weeks" = (
                    SELECT coalesce(jsonb_agg((w - 'RirDelta') || '{"Rir": null, "RepsDelta": 0}'::jsonb ORDER BY i), '[]'::jsonb)
                    FROM jsonb_array_elements("Weeks") WITH ORDINALITY AS t(w, i))
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                UPDATE "TrainingPrograms" SET "Weeks" = (
                    SELECT coalesce(jsonb_agg((w - 'Rir' - 'RepsDelta') || '{"RirDelta": 0}'::jsonb ORDER BY i), '[]'::jsonb)
                    FROM jsonb_array_elements("Weeks") WITH ORDINALITY AS t(w, i))
                """);
        }
    }
}
