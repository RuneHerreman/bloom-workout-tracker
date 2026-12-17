using Bloom.Domain.Reviews;
using Bloom.Domain.Users;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Configuration.Domain;

public class RecapDeliveryConfiguration : IEntityTypeConfiguration<RecapDelivery>
{
    public void Configure(EntityTypeBuilder<RecapDelivery> builder)
    {
        builder.ToTable("RecapDeliveries");

        builder.HasKey(d => d.Id);
        builder.Property(d => d.Id).ValueGeneratedNever();

        builder.Property(d => d.UserId).IsRequired();
        builder.Property(d => d.Kind).HasConversion<string>().HasMaxLength(16).IsRequired();
        builder.Property(d => d.PeriodStart).IsRequired();
        builder.Property(d => d.SentAt).IsRequired();

        builder.HasIndex(d => new { d.UserId, d.Kind, d.PeriodStart }).IsUnique();

        builder.HasOne<User>()
            .WithMany()
            .HasForeignKey(d => d.UserId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
