using Bloom.Domain.Health;
using Bloom.Domain.Users;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Configuration.Domain;

public class HeartRateDayConfiguration : IEntityTypeConfiguration<HeartRateDay>
{
    public void Configure(EntityTypeBuilder<HeartRateDay> builder)
    {
        builder.ToTable("HeartRateDays");

        builder.HasKey(d => d.Id);
        builder.Property(d => d.Id).ValueGeneratedNever();

        builder.Property(d => d.UserId).IsRequired();
        builder.Property(d => d.Date).IsRequired();
        builder.Property(d => d.Source).HasConversion<string>().HasMaxLength(16).IsRequired();
        builder.Property(d => d.AvgBpm).HasColumnType("numeric(5,1)");
        builder.Property(d => d.CreatedAt).IsRequired();
        builder.Property(d => d.UpdatedAt).IsRequired();

        // The samples are only read for one day at a time: one jsonb document, never loaded by range queries.
        builder.ComplexProperty(d => d.Samples, samples => samples.ToJson());

        // Idempotent imports: one row per (user, source, day).
        builder.HasIndex(d => new { d.UserId, d.Source, d.Date }).IsUnique();

        builder.HasOne<User>()
            .WithMany()
            .HasForeignKey(d => d.UserId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
