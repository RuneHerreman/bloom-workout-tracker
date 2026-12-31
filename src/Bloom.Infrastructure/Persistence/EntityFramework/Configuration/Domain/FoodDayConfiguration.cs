using Bloom.Domain.Nutrition;
using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Domain.Users;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Configuration.Domain;

public class FoodDayConfiguration : IEntityTypeConfiguration<FoodDay>
{
    public void Configure(EntityTypeBuilder<FoodDay> builder)
    {
        builder.ToTable("FoodDays");

        builder.HasKey(d => d.Id);
        builder.Property(d => d.Id).ValueGeneratedNever();
        // Postgres' own row version: a save based on an older row fails instead of undoing what came in between (#364).
        builder.Property<uint>("xmin").IsRowVersion();

        builder.Property(d => d.UserId).IsRequired();
        builder.Property(d => d.Date).IsRequired();
        builder.Property(d => d.Status).HasConversion<string>().HasMaxLength(16).IsRequired();
        builder.Ignore(d => d.Totals);
        builder.Ignore(d => d.WaterMl);

        // One day per user and date; also the index every read goes through.
        builder.HasIndex(d => new { d.UserId, d.Date }).IsUnique();

        builder.OwnsMany(d => d.Entries, e =>
        {
            e.ToJson();
            e.Property(p => p.Id).IsRequired();
            e.Property(p => p.ClientId);
            e.Property(p => p.Name);
            e.Property(p => p.Brand);
            e.Property(p => p.FoodId);
            e.Property(p => p.Grams);
            e.Property(p => p.ServingName);
            e.Property(p => p.ServingCount);
            e.Property(p => p.LoggedAt);
            e.Property(p => p.Imported);
            e.Property(p => p.IsWater);
            e.Property(p => p.Source);
            e.Property(p => p.ExternalId);
            e.Property(p => p.AmountText);
            e.Ignore(p => p.IsQuickAdd);
            e.OwnsOne(p => p.Nutrients, n => NutrientColumns.Map(n, json: true));
            e.OwnsOne(p => p.Per100G, n => NutrientColumns.Map(n, json: true));
        });

        builder.HasOne<User>()
            .WithMany()
            .HasForeignKey(d => d.UserId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
