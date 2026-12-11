using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Bloom.Infrastructure.Persistence.EntityFramework.Migrations.PostgreSQL
{
    /// <summary>
    /// Strava connections become activity-source connections (any app that records activities). Renamed in place so
    /// existing connections and their encrypted tokens keep working; every existing row is a Strava one. The old
    /// sync time was also the activity cursor, so it seeds <c>SyncedThrough</c>.
    /// </summary>
    public partial class ActivitySourceConnections : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                ALTER TABLE "StravaConnections" RENAME TO "ActivitySourceConnections";
                ALTER TABLE "ActivitySourceConnections" RENAME CONSTRAINT "PK_StravaConnections" TO "PK_ActivitySourceConnections";
                ALTER TABLE "ActivitySourceConnections" RENAME CONSTRAINT "FK_StravaConnections_Users_UserId" TO "FK_ActivitySourceConnections_Users_UserId";
                DROP INDEX "IX_StravaConnections_StravaAthleteId";
                DROP INDEX "IX_StravaConnections_UserId";

                ALTER TABLE "ActivitySourceConnections" RENAME COLUMN "AthleteName" TO "AccountName";
                ALTER TABLE "ActivitySourceConnections" RENAME COLUMN "StravaAthleteId" TO "ExternalAccountId";
                ALTER TABLE "ActivitySourceConnections" ALTER COLUMN "ExternalAccountId" TYPE character varying(200) USING "ExternalAccountId"::text;
                ALTER TABLE "ActivitySourceConnections" ADD COLUMN "Source" character varying(50) NOT NULL DEFAULT 'strava';
                ALTER TABLE "ActivitySourceConnections" ALTER COLUMN "Source" DROP DEFAULT;
                ALTER TABLE "ActivitySourceConnections" ADD COLUMN "SyncedThrough" timestamp with time zone NULL;
                UPDATE "ActivitySourceConnections" SET "SyncedThrough" = "LastSyncedAt";
                """);

            migrationBuilder.CreateIndex(
                name: "IX_ActivitySourceConnections_Source_ExternalAccountId",
                table: "ActivitySourceConnections",
                columns: new[] { "Source", "ExternalAccountId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_ActivitySourceConnections_UserId_Source",
                table: "ActivitySourceConnections",
                columns: new[] { "UserId", "Source" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Only Strava existed before; connections to other sources can't be kept.
            migrationBuilder.Sql("""
                DELETE FROM "ActivitySourceConnections" WHERE "Source" <> 'strava';
                DROP INDEX "IX_ActivitySourceConnections_Source_ExternalAccountId";
                DROP INDEX "IX_ActivitySourceConnections_UserId_Source";
                ALTER TABLE "ActivitySourceConnections" DROP COLUMN "SyncedThrough";
                ALTER TABLE "ActivitySourceConnections" DROP COLUMN "Source";
                ALTER TABLE "ActivitySourceConnections" ALTER COLUMN "ExternalAccountId" TYPE bigint USING "ExternalAccountId"::bigint;
                ALTER TABLE "ActivitySourceConnections" RENAME COLUMN "ExternalAccountId" TO "StravaAthleteId";
                ALTER TABLE "ActivitySourceConnections" RENAME COLUMN "AccountName" TO "AthleteName";
                ALTER TABLE "ActivitySourceConnections" RENAME CONSTRAINT "FK_ActivitySourceConnections_Users_UserId" TO "FK_StravaConnections_Users_UserId";
                ALTER TABLE "ActivitySourceConnections" RENAME CONSTRAINT "PK_ActivitySourceConnections" TO "PK_StravaConnections";
                ALTER TABLE "ActivitySourceConnections" RENAME TO "StravaConnections";
                """);

            migrationBuilder.CreateIndex(
                name: "IX_StravaConnections_StravaAthleteId",
                table: "StravaConnections",
                column: "StravaAthleteId",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_StravaConnections_UserId",
                table: "StravaConnections",
                column: "UserId",
                unique: true);
        }
    }
}
