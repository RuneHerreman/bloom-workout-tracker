using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Bloom.Infrastructure.Persistence.EntityFramework.Migrations.PostgreSQL
{
    /// <inheritdoc />
    public partial class ActivitySourceHealthCursor : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTime>(
                name: "HealthSyncedAt",
                table: "ActivitySourceConnections",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "InboxReviewOverlaps",
                table: "ActivitySourceConnections",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            // Google Health's health-data sync keeps its own cursor from now on, and its workouts are read by the activity
            // sync (which starts afresh: the inbox already knows every workout it has seen).
            migrationBuilder.Sql("""
                UPDATE "ActivitySourceConnections"
                SET "HealthSyncedAt" = "LastSyncedAt", "LastSyncedAt" = NULL, "InboxReviewOverlaps" = TRUE
                WHERE "Source" = 'google-health'
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""UPDATE "ActivitySourceConnections" SET "LastSyncedAt" = "HealthSyncedAt" WHERE "Source" = 'google-health'""");

            migrationBuilder.DropColumn(
                name: "HealthSyncedAt",
                table: "ActivitySourceConnections");

            migrationBuilder.DropColumn(
                name: "InboxReviewOverlaps",
                table: "ActivitySourceConnections");
        }
    }
}
