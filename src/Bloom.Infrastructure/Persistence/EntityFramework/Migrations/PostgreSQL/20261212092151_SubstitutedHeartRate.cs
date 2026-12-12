using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Bloom.Infrastructure.Persistence.EntityFramework.Migrations.PostgreSQL
{
    /// <inheritdoc />
    public partial class SubstitutedHeartRate : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTime>(
                name: "HeartRateLookedUpAt",
                table: "ActivityRoutes",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "HeartRateSource",
                table: "ActivityRoutes",
                type: "character varying(32)",
                maxLength: 32,
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "Stats_StartedAtUtc",
                table: "ActivityRoutes",
                type: "timestamp with time zone",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "HeartRateLookedUpAt",
                table: "ActivityRoutes");

            migrationBuilder.DropColumn(
                name: "HeartRateSource",
                table: "ActivityRoutes");

            migrationBuilder.DropColumn(
                name: "Stats_StartedAtUtc",
                table: "ActivityRoutes");
        }
    }
}
