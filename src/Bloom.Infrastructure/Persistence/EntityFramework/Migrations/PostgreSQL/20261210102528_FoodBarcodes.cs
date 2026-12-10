using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Bloom.Infrastructure.Persistence.EntityFramework.Migrations.PostgreSQL
{
    /// <inheritdoc />
    public partial class FoodBarcodes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "FoodBarcodes",
                columns: table => new
                {
                    Code = table.Column<string>(type: "character varying(14)", maxLength: 14, nullable: false),
                    FoodId = table.Column<Guid>(type: "uuid", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_FoodBarcodes", x => new { x.FoodId, x.Code });
                    table.ForeignKey(
                        name: "FK_FoodBarcodes_Foods_FoodId",
                        column: x => x.FoodId,
                        principalTable: "Foods",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_FoodBarcodes_Code",
                table: "FoodBarcodes",
                column: "Code");

            // Products saved from Open Food Facts kept their barcode as ExternalId: it becomes their first barcode, as a
            // GTIN-14 for the lengths with a check digit (8, 12, 13, 14) and as typed for a store's 6–7 digits.
            migrationBuilder.Sql("""
                INSERT INTO "FoodBarcodes" ("FoodId", "Code")
                SELECT "Id", CASE WHEN length("ExternalId") IN (6, 7) THEN "ExternalId" ELSE lpad("ExternalId", 14, '0') END
                FROM "Foods"
                WHERE "Source" = 'OpenFoodFacts' AND "ExternalId" ~ '^[0-9]+$' AND length("ExternalId") IN (6, 7, 8, 12, 13, 14);
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "FoodBarcodes");
        }
    }
}
