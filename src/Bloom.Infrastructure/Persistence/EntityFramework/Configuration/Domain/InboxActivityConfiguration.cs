using Bloom.Domain.ActivitySources;
using Bloom.Domain.Users;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Configuration.Domain;

public class InboxActivityConfiguration : IEntityTypeConfiguration<InboxActivity>
{
    public void Configure(EntityTypeBuilder<InboxActivity> builder)
    {
        builder.ToTable("InboxActivities");

        builder.HasKey(a => a.Id);
        builder.Property(a => a.Id).ValueGeneratedNever();

        builder.Property(a => a.UserId).IsRequired();
        builder.Property(a => a.Source).IsRequired().HasMaxLength(50);
        builder.Property(a => a.ActivityId).IsRequired().HasMaxLength(200);
        builder.Property(a => a.Name).IsRequired().HasMaxLength(200);
        builder.Property(a => a.Exercise).IsRequired().HasMaxLength(100);
        builder.Property(a => a.Category).IsRequired().HasMaxLength(20);
        builder.Property(a => a.StartedAt).IsRequired();
        builder.Property(a => a.Status).HasConversion<string>().HasMaxLength(16).IsRequired();
        builder.Property(a => a.CreatedAt).IsRequired();
        builder.Ignore(a => a.EndedAt);
        builder.Ignore(a => a.DurationMinutes);

        // One row per activity at its source, so a sync never brings back what was decided.
        builder.HasIndex(a => new { a.UserId, a.Source, a.ActivityId }).IsUnique();
        builder.HasIndex(a => new { a.UserId, a.Status });

        builder.HasOne<User>()
            .WithMany()
            .HasForeignKey(a => a.UserId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
