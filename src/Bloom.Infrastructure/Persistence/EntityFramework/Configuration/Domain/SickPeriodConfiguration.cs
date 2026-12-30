using Bloom.Domain.SickDays;
using Bloom.Domain.Users;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Configuration.Domain;

public class SickPeriodConfiguration : IEntityTypeConfiguration<SickPeriod>
{
    public void Configure(EntityTypeBuilder<SickPeriod> builder)
    {
        builder.ToTable("SickPeriods");

        builder.HasKey(p => p.Id);
        builder.Property(p => p.Id).ValueGeneratedNever();

        builder.Property(p => p.UserId).IsRequired();
        builder.Property(p => p.StartDate).IsRequired();

        builder.HasIndex(p => new { p.UserId, p.StartDate }).IsUnique();

        builder.HasOne<User>()
            .WithMany()
            .HasForeignKey(p => p.UserId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
