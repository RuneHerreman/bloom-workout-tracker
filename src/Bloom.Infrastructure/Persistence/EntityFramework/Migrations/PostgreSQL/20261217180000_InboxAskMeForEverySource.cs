using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Bloom.Infrastructure.Persistence.EntityFramework.Migrations.PostgreSQL
{
    /// <inheritdoc />
    public partial class InboxAskMeForEverySource : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Every new connection starts on "Ask me", but before InboxModeWithoutDefault the database default turned that
            // into "Auto" on insert. InboxModeWithoutDefault fixed Google Health only; this does the same for every other
            // source (Strava, ...). Only connections still on exactly what connecting set (20 minutes, every kind) change.
            migrationBuilder.Sql("""
                UPDATE "ActivitySourceConnections"
                SET "InboxMode" = 'Inbox', "InboxReviewOverlaps" = TRUE
                WHERE "Source" <> 'google-health' AND "InboxMode" = 'Auto' AND "InboxMinMinutes" = 20
                  AND "InboxCategoryRules" = ''
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Data only: which connections were changed isn't kept, so nothing to undo.
        }
    }
}
