using Bloom.Domain.ActivitySources;
using Bloom.Domain.Users;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Configuration.Domain;

public class PublishedWorkoutConfiguration : IEntityTypeConfiguration<PublishedWorkout>
{
    public void Configure(EntityTypeBuilder<PublishedWorkout> builder)
    {
        builder.ToTable("PublishedWorkouts");

        builder.HasKey(p => p.Id);
        builder.Property(p => p.Id).ValueGeneratedNever();

        builder.Property(p => p.UserId).IsRequired();
        builder.Property(p => p.Source).IsRequired().HasMaxLength(50);
        builder.Property(p => p.ExternalAccountId).IsRequired().HasMaxLength(200);
        builder.Property(p => p.ExternalId).IsRequired().HasMaxLength(200);
        builder.Property(p => p.Fingerprint).IsRequired().HasMaxLength(64);

        builder.HasIndex(p => new { p.UserId, p.Source, p.PlannedOn }).IsUnique();

        builder.HasOne<User>()
            .WithMany()
            .HasForeignKey(p => p.UserId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
