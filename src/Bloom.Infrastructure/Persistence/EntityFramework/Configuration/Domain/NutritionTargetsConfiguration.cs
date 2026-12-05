using Bloom.Domain.Nutrition;
using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Domain.Users;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Configuration.Domain;

public class NutritionTargetsConfiguration : IEntityTypeConfiguration<NutritionTargets>
{
    public void Configure(EntityTypeBuilder<NutritionTargets> builder)
    {
        builder.ToTable("NutritionTargets");

        builder.HasKey(t => t.Id);
        builder.Property(t => t.Id).ValueGeneratedNever();
        builder.Property(t => t.UserId).IsRequired();
        builder.HasIndex(t => t.UserId).IsUnique();
        builder.Property(t => t.Kcal).IsRequired();
        builder.Property(t => t.ProteinG).IsRequired();
        builder.Property(t => t.CarbsG).IsRequired();
        builder.Property(t => t.FatG).IsRequired();
        builder.Property(t => t.UpdatedAt).IsRequired();

        builder.HasOne<User>()
            .WithMany()
            .HasForeignKey(t => t.UserId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
