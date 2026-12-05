using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Bloom.Infrastructure.Persistence.EntityFramework.Migrations.PostgreSQL
{
    /// <inheritdoc />
    public partial class AddActivityRoutes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "ActivityRoutes",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    UserId = table.Column<Guid>(type: "uuid", nullable: false),
                    LoggedWorkoutId = table.Column<Guid>(type: "uuid", nullable: false),
                    Sport = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    StartedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    Status = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    FailureReason = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: true),
                    SourceHash = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    Version = table.Column<int>(type: "integer", nullable: false),
                    ProcessedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    Polyline = table.Column<string>(type: "text", nullable: true),
                    Stats_AvgCadence = table.Column<double>(type: "double precision", nullable: true),
                    Stats_AvgHr = table.Column<double>(type: "double precision", nullable: true),
                    Stats_AvgPowerW = table.Column<double>(type: "double precision", nullable: true),
                    Stats_DistanceM = table.Column<double>(type: "double precision", nullable: true),
                    Stats_ElapsedSeconds = table.Column<double>(type: "double precision", nullable: true),
                    Stats_ElevationGainM = table.Column<double>(type: "double precision", nullable: true),
                    Stats_ElevationLossM = table.Column<double>(type: "double precision", nullable: true),
                    Stats_MaxHr = table.Column<int>(type: "integer", nullable: true),
                    Stats_MovingSeconds = table.Column<double>(type: "double precision", nullable: true),
                    Streams = table.Column<string>(type: "jsonb", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ActivityRoutes", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ActivityRoutes_LoggedWorkouts_LoggedWorkoutId",
                        column: x => x.LoggedWorkoutId,
                        principalTable: "LoggedWorkouts",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_ActivityRoutes_Users_UserId",
                        column: x => x.UserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_ActivityRoutes_LoggedWorkoutId",
                table: "ActivityRoutes",
                column: "LoggedWorkoutId",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_ActivityRoutes_UserId_StartedAt",
                table: "ActivityRoutes",
                columns: new[] { "UserId", "StartedAt" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "ActivityRoutes");
        }
    }
}
