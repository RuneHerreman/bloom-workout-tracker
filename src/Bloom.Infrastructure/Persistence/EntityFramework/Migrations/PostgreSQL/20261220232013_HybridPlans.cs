using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Bloom.Infrastructure.Persistence.EntityFramework.Migrations.PostgreSQL
{
    /// <inheritdoc />
    public partial class HybridPlans : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateOnly>(
                name: "EndDate",
                table: "TrainingPrograms",
                type: "date",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "RaceId",
                table: "TrainingPrograms",
                type: "uuid",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "EndDate",
                table: "TrainingPrograms");

            migrationBuilder.DropColumn(
                name: "RaceId",
                table: "TrainingPrograms");
        }
    }
}
