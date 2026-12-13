using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Bloom.Infrastructure.Persistence.EntityFramework.Migrations.PostgreSQL
{
    /// <inheritdoc />
    public partial class InboxModeWithoutDefault : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AlterColumn<string>(
                name: "InboxMode",
                table: "ActivitySourceConnections",
                type: "character varying(16)",
                maxLength: 16,
                nullable: false,
                oldClrType: typeof(string),
                oldType: "character varying(16)",
                oldMaxLength: 16,
                oldDefaultValue: "Auto");

            // Google Health connections were meant to start in the inbox, but the old default turned "Inbox" into "Auto" on
            // insert. Those still on exactly what connecting set (20 minutes, every kind, overlaps reviewed) go back to it.
            migrationBuilder.Sql("""
                UPDATE "ActivitySourceConnections"
                SET "InboxMode" = 'Inbox'
                WHERE "Source" = 'google-health' AND "InboxMode" = 'Auto' AND "InboxMinMinutes" = 20
                  AND "InboxCategoryRules" = '' AND "InboxReviewOverlaps" = TRUE
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AlterColumn<string>(
                name: "InboxMode",
                table: "ActivitySourceConnections",
                type: "character varying(16)",
                maxLength: 16,
                nullable: false,
                defaultValue: "Auto",
                oldClrType: typeof(string),
                oldType: "character varying(16)",
                oldMaxLength: 16);
        }
    }
}
