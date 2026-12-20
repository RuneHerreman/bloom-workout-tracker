using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Bloom.Infrastructure.Persistence.EntityFramework.Migrations.PostgreSQL
{
    /// <inheritdoc />
    public partial class ReconnectEmails : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Connection problems was stored as on for everyone while it couldn't be chosen yet; notifications are opt-in.
            migrationBuilder.Sql("""UPDATE "Users" SET "Preferences" = jsonb_set("Preferences", '{ConnectionProblemNotification}', 'false') WHERE "Preferences" ? 'ConnectionProblemNotification';""");

            migrationBuilder.AddColumn<string>(
                name: "Language",
                table: "Users",
                type: "character varying(8)",
                maxLength: 8,
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "ReconnectEmailSentAt",
                table: "ActivitySourceConnections",
                type: "timestamp with time zone",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "Language",
                table: "Users");

            migrationBuilder.DropColumn(
                name: "ReconnectEmailSentAt",
                table: "ActivitySourceConnections");
        }
    }
}
