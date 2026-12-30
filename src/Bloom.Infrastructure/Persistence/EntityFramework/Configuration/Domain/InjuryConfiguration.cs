using Bloom.Domain.Injuries;
using Bloom.Domain.Users;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Configuration.Domain;

public class InjuryConfiguration : IEntityTypeConfiguration<Injury>
{
    public void Configure(EntityTypeBuilder<Injury> builder)
    {
        builder.ToTable("Injuries");

        builder.HasKey(i => i.Id);
        builder.Property(i => i.Id).ValueGeneratedNever();

        builder.Property(i => i.UserId).IsRequired();
        builder.Property(i => i.Area).HasConversion<string>().HasMaxLength(20).IsRequired();
        builder.Property(i => i.Side).HasConversion<string>().HasMaxLength(10);
        builder.Property(i => i.StartDate).IsRequired();
        builder.OwnsMany(i => i.Exercises, e =>
        {
            e.ToJson();
            e.Property(x => x.ExerciseId);
            e.Property(x => x.Avoid);
        });

        builder.HasIndex(i => i.UserId);

        builder.HasOne<User>()
            .WithMany()
            .HasForeignKey(i => i.UserId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
