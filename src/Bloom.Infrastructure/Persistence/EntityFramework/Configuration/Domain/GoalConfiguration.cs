using Bloom.Domain.Goals;
using Bloom.Domain.Users;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Configuration.Domain;

public class GoalConfiguration : IEntityTypeConfiguration<Goal>
{
    public void Configure(EntityTypeBuilder<Goal> builder)
    {
        builder.ToTable("Goals");

        builder.HasKey(g => g.Id);
        builder.Property(g => g.Id).ValueGeneratedNever();
        builder.Property(g => g.UserId).IsRequired();
        builder.HasIndex(g => g.UserId);
        builder.Property(g => g.StartValue).HasPrecision(10, 2);
        builder.Ignore(g => g.LowerIsBetter);

        builder.OwnsOne(g => g.Target, target =>
        {
            target.Property(t => t.Kind).HasConversion<string>().HasMaxLength(16).IsRequired();
            target.Property(t => t.Value).HasPrecision(10, 2).IsRequired();
            target.Property(t => t.ExerciseId);
            target.Property(t => t.Reps);
            target.Property(t => t.DistanceKm).HasPrecision(8, 3);
            target.Property(t => t.Periods);
            target.Ignore(t => t.IsBody);
            target.Ignore(t => t.IsPeriodic);
        });
        builder.Navigation(g => g.Target).IsRequired();

        builder.HasOne<User>()
            .WithMany()
            .HasForeignKey(g => g.UserId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
