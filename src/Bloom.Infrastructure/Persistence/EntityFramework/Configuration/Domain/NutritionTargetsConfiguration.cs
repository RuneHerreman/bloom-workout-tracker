using Bloom.Domain.Nutrition;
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
        builder.Property(t => t.UpdatedAt).IsRequired();
        builder.Ignore(t => t.Current);

        builder.OwnsMany(t => t.History, h =>
        {
            h.ToJson();
            h.Property(p => p.From);
            h.Property(p => p.Kcal);
            h.Property(p => p.ProteinG);
            h.Property(p => p.CarbsG);
            h.Property(p => p.FatG);
        });

        builder.HasOne<User>()
            .WithMany()
            .HasForeignKey(t => t.UserId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
