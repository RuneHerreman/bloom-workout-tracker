using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Bloom.Infrastructure.Persistence.EntityFramework.Migrations.PostgreSQL
{
    /// <inheritdoc />
    public partial class GoogleHealthAsActivitySource : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AlterColumn<string>(
                name: "RefreshToken",
                table: "ActivitySourceConnections",
                type: "character varying(4096)",
                maxLength: 4096,
                nullable: false,
                oldClrType: typeof(string),
                oldType: "character varying(2048)",
                oldMaxLength: 2048);

            migrationBuilder.AlterColumn<string>(
                name: "AccessToken",
                table: "ActivitySourceConnections",
                type: "character varying(4096)",
                maxLength: 4096,
                nullable: false,
                oldClrType: typeof(string),
                oldType: "character varying(2048)",
                oldMaxLength: 2048);

            migrationBuilder.AddColumn<string>(
                name: "InboxCategoryRules",
                table: "ActivitySourceConnections",
                type: "character varying(100)",
                maxLength: 100,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<int>(
                name: "InboxMinMinutes",
                table: "ActivitySourceConnections",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<string>(
                name: "InboxMode",
                table: "ActivitySourceConnections",
                type: "character varying(16)",
                maxLength: 16,
                nullable: false,
                defaultValue: "Auto");

            migrationBuilder.AddColumn<string>(
                name: "SubscriptionId",
                table: "ActivitySourceConnections",
                type: "character varying(64)",
                maxLength: 64,
                nullable: true);

            // Google Health is one more activity source now: its connections move over as they are. The tokens stay
            // encrypted under their old purpose, which ActivitySourceConnections still reads (and re-encrypts on the next save).
            migrationBuilder.Sql("""
                INSERT INTO "ActivitySourceConnections"
                    ("Id", "UserId", "Source", "ExternalAccountId", "AccessToken", "RefreshToken", "ExpiresAt", "AccountName", "ConnectedAt",
                     "LastSyncedAt", "SyncedThrough", "SubscriptionId", "InboxMode", "InboxMinMinutes", "InboxCategoryRules")
                SELECT "Id", "UserId", 'google-health', "HealthUserId", "AccessToken", "RefreshToken", "ExpiresAt", 'Google Health', "ConnectedAt",
                       "LastSyncedAt", NULL, "SubscriptionId", "ExerciseMode", "ExerciseMinMinutes", "ExerciseCategoryRules"
                FROM "GoogleHealthConnections"
                """);

            migrationBuilder.DropTable(
                name: "GoogleHealthConnections");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "GoogleHealthConnections",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    AccessToken = table.Column<string>(type: "character varying(4096)", maxLength: 4096, nullable: false),
                    ConnectedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    ExerciseCategoryRules = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false, defaultValue: ""),
                    ExerciseMinMinutes = table.Column<int>(type: "integer", nullable: false, defaultValue: 20),
                    ExerciseMode = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false, defaultValue: "Inbox"),
                    ExpiresAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    HealthUserId = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    LastSyncedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    RefreshToken = table.Column<string>(type: "character varying(4096)", maxLength: 4096, nullable: false),
                    SubscriptionId = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: true),
                    UserId = table.Column<Guid>(type: "uuid", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_GoogleHealthConnections", x => x.Id);
                    table.ForeignKey(
                        name: "FK_GoogleHealthConnections_Users_UserId",
                        column: x => x.UserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_GoogleHealthConnections_HealthUserId",
                table: "GoogleHealthConnections",
                column: "HealthUserId",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_GoogleHealthConnections_UserId",
                table: "GoogleHealthConnections",
                column: "UserId",
                unique: true);

            migrationBuilder.Sql("""
                INSERT INTO "GoogleHealthConnections"
                    ("Id", "UserId", "HealthUserId", "AccessToken", "RefreshToken", "ExpiresAt", "ConnectedAt", "LastSyncedAt", "SubscriptionId",
                     "ExerciseMode", "ExerciseMinMinutes", "ExerciseCategoryRules")
                SELECT "Id", "UserId", "ExternalAccountId", "AccessToken", "RefreshToken", "ExpiresAt", "ConnectedAt", "LastSyncedAt", "SubscriptionId",
                       "InboxMode", "InboxMinMinutes", "InboxCategoryRules"
                FROM "ActivitySourceConnections" WHERE "Source" = 'google-health'
                """);
            migrationBuilder.Sql("""DELETE FROM "ActivitySourceConnections" WHERE "Source" = 'google-health'""");

            migrationBuilder.DropColumn(
                name: "InboxCategoryRules",
                table: "ActivitySourceConnections");

            migrationBuilder.DropColumn(
                name: "InboxMinMinutes",
                table: "ActivitySourceConnections");

            migrationBuilder.DropColumn(
                name: "InboxMode",
                table: "ActivitySourceConnections");

            migrationBuilder.DropColumn(
                name: "SubscriptionId",
                table: "ActivitySourceConnections");

            migrationBuilder.AlterColumn<string>(
                name: "RefreshToken",
                table: "ActivitySourceConnections",
                type: "character varying(2048)",
                maxLength: 2048,
                nullable: false,
                oldClrType: typeof(string),
                oldType: "character varying(4096)",
                oldMaxLength: 4096);

            migrationBuilder.AlterColumn<string>(
                name: "AccessToken",
                table: "ActivitySourceConnections",
                type: "character varying(2048)",
                maxLength: 2048,
                nullable: false,
                oldClrType: typeof(string),
                oldType: "character varying(4096)",
                oldMaxLength: 4096);
        }
    }
}
