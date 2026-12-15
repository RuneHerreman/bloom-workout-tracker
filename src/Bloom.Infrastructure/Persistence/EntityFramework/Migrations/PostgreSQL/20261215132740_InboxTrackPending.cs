using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Bloom.Infrastructure.Persistence.EntityFramework.Migrations.PostgreSQL
{
    /// <inheritdoc />
    public partial class InboxTrackPending : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "TrackPending",
                table: "InboxActivities",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            // Accepting or linking didn't bring the route along before: those that had one still owe it, and
            // AttachInboxTracks fetches it.
            migrationBuilder.Sql("""
                UPDATE "InboxActivities" SET "TrackPending" = TRUE
                WHERE "HasTrack" AND "LoggedWorkoutId" IS NOT NULL AND "Status" IN ('Accepted', 'Merged');
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "TrackPending",
                table: "InboxActivities");
        }
    }
}
