using Bloom.Domain.Nutrition;
using Bloom.Domain.Users;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Configuration.Domain;

public class NutritionGoalConfiguration : IEntityTypeConfiguration<NutritionGoal>
{
    public void Configure(EntityTypeBuilder<NutritionGoal> builder)
    {
        builder.ToTable("NutritionGoals");

        builder.HasKey(g => g.Id);
        builder.Property(g => g.Id).ValueGeneratedNever();
        builder.Property(g => g.UserId).IsRequired();
        builder.HasIndex(g => g.UserId).IsUnique();
        builder.Property(g => g.Goal).HasConversion<string>().HasMaxLength(16).IsRequired();
        builder.Property(g => g.RatePct).HasPrecision(4, 2).IsRequired();
        builder.Property(g => g.ProteinPerKg).HasPrecision(3, 1).IsRequired();
        builder.Property(g => g.Split).HasConversion<string>().HasMaxLength(16).IsRequired();
        builder.Property(g => g.CheckInDay).HasConversion<string>().HasMaxLength(16).IsRequired();
        builder.Property(g => g.TrainingShiftPct).IsRequired();
        builder.Property(g => g.TargetWeightKg).HasPrecision(5, 1);
        builder.Property(g => g.GoalChangedAt).IsRequired();
        builder.Ignore(g => g.SignedRatePct);

        builder.HasOne<User>()
            .WithMany()
            .HasForeignKey(g => g.UserId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
