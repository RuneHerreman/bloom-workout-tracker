using Bloom.Domain.Health;
using Bloom.Domain.Users;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Configuration.Domain;

public class WellnessCheckInConfiguration : IEntityTypeConfiguration<WellnessCheckIn>
{
    public void Configure(EntityTypeBuilder<WellnessCheckIn> builder)
    {
        builder.ToTable("WellnessCheckIns");

        builder.HasKey(c => c.Id);
        builder.Property(c => c.Id).ValueGeneratedNever();

        builder.Property(c => c.UserId).IsRequired();
        builder.Property(c => c.Date).IsRequired();
        builder.Ignore(c => c.Score);

        // One check-in per day.
        builder.HasIndex(c => new { c.UserId, c.Date }).IsUnique();

        builder.HasOne<User>()
            .WithMany()
            .HasForeignKey(c => c.UserId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
