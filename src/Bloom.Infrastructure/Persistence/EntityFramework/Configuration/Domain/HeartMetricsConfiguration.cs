using Bloom.Domain.Health;
using Bloom.Domain.Users;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Configuration.Domain;

public class HeartMetricsConfiguration : IEntityTypeConfiguration<HeartMetrics>
{
    public void Configure(EntityTypeBuilder<HeartMetrics> builder)
    {
        builder.ToTable("HeartMetrics");

        builder.Property(m => m.Date).IsRequired();
        builder.Property(m => m.HrvRmssdMs).HasColumnType("numeric");
        builder.Property(m => m.SpO2Pct).HasColumnType("numeric(4,1)");
        builder.Property(m => m.RespiratoryRate).HasColumnType("numeric");
        builder.Property(m => m.SkinTempDeltaC).HasColumnType("numeric");
        builder.Property(m => m.Vo2Max).HasColumnType("numeric");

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
