using Bloom.Domain.Health;
using Bloom.Domain.Users;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Configuration.Domain;

public class DailyActivityConfiguration : IEntityTypeConfiguration<DailyActivity>
{
    public void Configure(EntityTypeBuilder<DailyActivity> builder)
    {
        builder.ToTable("DailyActivities");

        builder.Property(m => m.Date).IsRequired();
        builder.Property(m => m.ActiveKcal).HasColumnType("numeric(7,1)");
        builder.Property(m => m.DistanceM).HasColumnType("numeric(8,1)");

        builder.HasKey(m => m.Id);
        builder.Property(m => m.Id).ValueGeneratedNever();

        builder.Property(m => m.UserId).IsRequired();
        builder.Property(m => m.Source).HasConversion<string>().HasMaxLength(16).IsRequired();
        builder.Property(m => m.ExternalId).HasMaxLength(200).IsRequired();
        builder.Property(m => m.CreatedAt).IsRequired();
        builder.Property(m => m.UpdatedAt).IsRequired();

        // Idempotent imports: one row per (user, source, external id).
        builder.HasIndex(m => new { m.UserId, m.Source, m.ExternalId }).IsUnique();
        builder.HasIndex(m => new { m.UserId, m.Date });

        builder.HasOne<User>()
            .WithMany()
            .HasForeignKey(m => m.UserId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
