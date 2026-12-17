using Bloom.Domain.Nutrition;
using Bloom.Domain.Users;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Configuration.Domain;

public class WaterDayConfiguration : IEntityTypeConfiguration<WaterDay>
{
    public void Configure(EntityTypeBuilder<WaterDay> builder)
    {
        builder.ToTable("WaterDays");

        builder.HasKey(d => d.Id);
        builder.Property(d => d.Id).ValueGeneratedNever();

        builder.Property(d => d.UserId).IsRequired();
        builder.Property(d => d.Date).IsRequired();
        builder.Property(d => d.Ml).IsRequired();

        builder.HasIndex(d => new { d.UserId, d.Date }).IsUnique();

        builder.HasOne<User>()
            .WithMany()
            .HasForeignKey(d => d.UserId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
