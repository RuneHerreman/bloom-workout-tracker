using Bloom.Domain.Health;
using Bloom.Domain.Users;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Configuration.Domain;

public class SleepSessionConfiguration : IEntityTypeConfiguration<SleepSession>
{
    public void Configure(EntityTypeBuilder<SleepSession> builder)
    {
        builder.ToTable("SleepSessions");

        builder.Property(m => m.StartUtc).IsRequired();
        builder.Property(m => m.EndUtc).IsRequired();
        builder.Property(m => m.UtcOffsetMinutes).IsRequired();
        builder.Property(m => m.Date).IsRequired();
        builder.Property(m => m.AsleepMin).IsRequired();
        builder.Property(m => m.EfficiencyPct).HasColumnType("numeric(4,1)");

        // The night over time is only read for one night at a time: one jsonb document.
        builder.ComplexProperty(m => m.Stages, stages => stages.ToJson());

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
