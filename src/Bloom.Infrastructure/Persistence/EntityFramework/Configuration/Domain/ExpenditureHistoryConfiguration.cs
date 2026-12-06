using Bloom.Domain.Nutrition;
using Bloom.Domain.Users;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Configuration.Domain;

public class ExpenditureHistoryConfiguration : IEntityTypeConfiguration<ExpenditureHistory>
{
    public void Configure(EntityTypeBuilder<ExpenditureHistory> builder)
    {
        builder.ToTable("ExpenditureHistories");

        builder.HasKey(h => h.Id);
        builder.Property(h => h.Id).ValueGeneratedNever();
        builder.Property(h => h.UserId).IsRequired();
        builder.HasIndex(h => h.UserId).IsUnique();
        builder.Property(h => h.IsStale).IsRequired();
        builder.Property(h => h.CalculatedAt);

        builder.OwnsMany(h => h.Estimates, e =>
        {
            e.ToJson();
            e.Property(p => p.Date);
            e.Property(p => p.Kcal);
            e.Property(p => p.Quality).HasConversion<string>();
        });

        // Another app's estimates (a MacroFactor export), kept apart from Bloom's own.
        builder.OwnsMany(h => h.Imported, e =>
        {
            e.ToJson();
            e.Property(p => p.Date);
            e.Property(p => p.Kcal);
        });

        builder.HasOne<User>()
            .WithMany()
            .HasForeignKey(h => h.UserId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
