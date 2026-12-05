using Bloom.Domain.Reviews;
using Bloom.Domain.Users;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Configuration.Domain;

public class YearInReviewDeliveryConfiguration : IEntityTypeConfiguration<YearInReviewDelivery>
{
    public void Configure(EntityTypeBuilder<YearInReviewDelivery> builder)
    {
        builder.ToTable("YearInReviewDeliveries");

        builder.HasKey(d => d.Id);
        builder.Property(d => d.Id).ValueGeneratedNever();

        builder.Property(d => d.UserId).IsRequired();
        builder.Property(d => d.Year).IsRequired();
        builder.Property(d => d.SentAt).IsRequired();

        // The guarantee: a user is marked as sent at most once per year, even if two runs race.
        builder.HasIndex(d => new { d.UserId, d.Year }).IsUnique();

        builder.HasOne<User>()
            .WithMany()
            .HasForeignKey(d => d.UserId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
