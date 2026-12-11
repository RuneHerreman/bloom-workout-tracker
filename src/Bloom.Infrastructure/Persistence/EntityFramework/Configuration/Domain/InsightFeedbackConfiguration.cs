using Bloom.Domain.Insights;
using Bloom.Domain.Users;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Configuration.Domain;

public class InsightFeedbackConfiguration : IEntityTypeConfiguration<InsightFeedback>
{
    public void Configure(EntityTypeBuilder<InsightFeedback> builder)
    {
        builder.ToTable("InsightFeedback");

        builder.HasKey(f => f.Id);
        builder.Property(f => f.Id).ValueGeneratedNever();

        builder.Property(f => f.UserId).IsRequired();
        builder.Property(f => f.Outcome).HasMaxLength(InsightFeedback.MaxKeyLength).IsRequired();
        builder.Property(f => f.Predictor).HasMaxLength(InsightFeedback.MaxKeyLength).IsRequired();

        builder.HasIndex(f => new { f.UserId, f.Outcome, f.Predictor }).IsUnique();

        builder.HasOne<User>()
            .WithMany()
            .HasForeignKey(f => f.UserId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
