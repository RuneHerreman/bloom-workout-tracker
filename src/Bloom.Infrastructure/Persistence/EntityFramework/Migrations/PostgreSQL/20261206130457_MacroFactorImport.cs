using System;
using System.Collections.Generic;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Bloom.Infrastructure.Persistence.EntityFramework.Migrations.PostgreSQL
{
    /// <inheritdoc />
    public partial class MacroFactorImport : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<List<DateOnly>>(
                name: "ExpenditureDates",
                table: "ImportBatches",
                type: "date[]",
                nullable: false,
                // Earlier imports added no food or expenditure.
                defaultValueSql: "'{}'::date[]");

            migrationBuilder.AddColumn<List<DateOnly>>(
                name: "FoodDates",
                table: "ImportBatches",
                type: "date[]",
                nullable: false,
                // Earlier imports added no food or expenditure.
                defaultValueSql: "'{}'::date[]");

            migrationBuilder.AddColumn<List<Guid>>(
                name: "FoodEntryIds",
                table: "ImportBatches",
                type: "uuid[]",
                nullable: false,
                // Earlier imports added no food or expenditure.
                defaultValueSql: "'{}'::uuid[]");

            migrationBuilder.AddColumn<string>(
                name: "Imported",
                table: "ExpenditureHistories",
                type: "jsonb",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "ExpenditureDates",
                table: "ImportBatches");

            migrationBuilder.DropColumn(
                name: "FoodDates",
                table: "ImportBatches");

            migrationBuilder.DropColumn(
                name: "FoodEntryIds",
                table: "ImportBatches");

            migrationBuilder.DropColumn(
                name: "Imported",
                table: "ExpenditureHistories");
        }
    }
}
