using Bloom.Domain.Nutrition;
using Bloom.Domain.Users;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Configuration.Domain;

public class CheckInConfiguration : IEntityTypeConfiguration<CheckIn>
{
    public void Configure(EntityTypeBuilder<CheckIn> builder)
    {
        builder.ToTable("CheckIns");

        builder.HasKey(c => c.Id);
        builder.Property(c => c.Id).ValueGeneratedNever();
        builder.Property(c => c.UserId).IsRequired();
        // One check-in per user and week, also when the job runs twice at once.
        builder.HasIndex(c => new { c.UserId, c.WeekStart }).IsUnique();
        builder.Property(c => c.WeekStart).IsRequired();
        builder.Property(c => c.CreatedAt).IsRequired();
        builder.Property(c => c.ExpenditureKcal).IsRequired();
        builder.Property(c => c.PreviousKcal);
        builder.Property(c => c.Kcal).IsRequired();
        builder.Property(c => c.ProteinG).IsRequired();
        builder.Property(c => c.CarbsG).IsRequired();
        builder.Property(c => c.FatG).IsRequired();
        builder.Property(c => c.FloorApplied).IsRequired();
        builder.Property(c => c.Limited).IsRequired();
        builder.Property(c => c.Status).HasConversion<string>().HasMaxLength(16).IsRequired();
        builder.Property(c => c.ResolvedAt);

        builder.HasOne<User>()
            .WithMany()
            .HasForeignKey(c => c.UserId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
