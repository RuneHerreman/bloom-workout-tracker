using Bloom.Domain.Nutrition;
using Bloom.Domain.Users;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Configuration.Domain;

public class SavedMealConfiguration : IEntityTypeConfiguration<SavedMeal>
{
    public void Configure(EntityTypeBuilder<SavedMeal> builder)
    {
        builder.ToTable("SavedMeals");

        builder.HasKey(m => m.Id);
        builder.Property(m => m.Id).ValueGeneratedNever();

        builder.Property(m => m.UserId).IsRequired();
        builder.Property(m => m.Name).HasMaxLength(SavedMeal.MaxNameLength).IsRequired();
        builder.Property(m => m.Icon).HasMaxLength(Food.MaxIconLength).IsRequired(false);
        builder.Property(m => m.Description).HasMaxLength(SavedMeal.MaxDescriptionLength).IsRequired(false);
        builder.Property(m => m.CreatedAt).IsRequired();
        builder.Ignore(m => m.Totals);

        builder.OwnsMany(m => m.Items, i =>
        {
            i.ToJson();
            i.Property(p => p.FoodId);
            i.Property(p => p.Name);
            i.Property(p => p.Brand);
            i.Property(p => p.Grams);
            i.Property(p => p.ServingName);
            i.Property(p => p.ServingCount);
            i.Ignore(p => p.IsQuickAdd);
            i.OwnsOne(p => p.Nutrients, n => NutrientColumns.Map(n, json: true));
            i.OwnsOne(p => p.Per100G, n => NutrientColumns.Map(n, json: true));
        });

        builder.HasIndex(m => m.UserId);

        builder.HasOne<User>()
            .WithMany()
            .HasForeignKey(m => m.UserId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
