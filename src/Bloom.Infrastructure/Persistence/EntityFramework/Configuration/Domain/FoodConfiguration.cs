using Bloom.Domain.Nutrition;
using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Domain.Users;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Configuration.Domain;

public class FoodConfiguration : IEntityTypeConfiguration<Food>
{
    public void Configure(EntityTypeBuilder<Food> builder)
    {
        builder.ToTable("Foods");

        builder.HasKey(f => f.Id);
        builder.Property(f => f.Id).ValueGeneratedNever();

        builder.Property(f => f.UserId).IsRequired();
        builder.Property(f => f.Name).HasMaxLength(Food.MaxNameLength).IsRequired();
        builder.Property(f => f.Brand).HasMaxLength(Food.MaxBrandLength).IsRequired(false);
        builder.Property(f => f.Source).HasConversion<string>().HasMaxLength(16).IsRequired();
        builder.Property(f => f.ExternalId).HasMaxLength(64).IsRequired(false);
        builder.Property(f => f.Icon).HasMaxLength(Food.MaxIconLength).IsRequired(false);
        builder.Property(f => f.Description).HasMaxLength(Food.MaxDescriptionLength).IsRequired(false);
        // A text[] column over the private list; the property is its read-only view.
        builder.Ignore(f => f.Steps);
        builder.Property<List<string>>("_steps").HasColumnName("Steps").IsRequired();
        builder.Property(f => f.CreatedAt).IsRequired();
        builder.Property(f => f.UpdatedAt).IsRequired();

        builder.OwnsOne(f => f.Per100G, n => NutrientColumns.Map(n));
        builder.Navigation(f => f.Per100G).IsRequired();

        builder.OwnsMany(f => f.Servings, s =>
        {
            s.ToJson();
            s.Property(p => p.Name);
            s.Property(p => p.Grams);
        });

        builder.Property(f => f.CookedGrams).HasPrecision(8, 1).IsRequired(false);
        builder.Property(f => f.RecipeServings).IsRequired(false);
        builder.OwnsMany(f => f.Ingredients, i =>
        {
            i.ToJson();
            // By convention the key to the owning food would be "FoodId" and swallow the ingredient's own FoodId.
            i.WithOwner().HasForeignKey("RecipeId");
            i.Property(p => p.FoodId);
            i.Property(p => p.Name);
            i.Property(p => p.Grams);
            i.Property(p => p.ServingName);
            i.Property(p => p.ServingCount);
            i.Ignore(p => p.Total);
            i.OwnsOne(p => p.Per100G, n => NutrientColumns.Map(n, json: true));
        });

        // A table of their own, so a scan finds the food by index. One per user is kept by the use cases (a barcode
        // on another of your foods moves), not by the database: the user is on the food, not on this row.
        builder.OwnsMany(f => f.Barcodes, b =>
        {
            b.ToTable("FoodBarcodes");
            b.WithOwner().HasForeignKey("FoodId");
            b.Property(p => p.Code).HasMaxLength(Barcode.GtinLength).IsRequired();
            b.HasKey("FoodId", nameof(Barcode.Code));
            b.HasIndex(p => p.Code);
            b.Ignore(p => p.Display);
        });

        builder.HasIndex(f => f.UserId);
        // One copy per outside product and user: picking the same barcode again reuses it.
        builder.HasIndex(f => new { f.UserId, f.Source, f.ExternalId })
            .IsUnique()
            .HasFilter("\"ExternalId\" IS NOT NULL");

        builder.HasOne<User>()
            .WithMany()
            .HasForeignKey(f => f.UserId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
