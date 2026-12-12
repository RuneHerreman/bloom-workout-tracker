using Bloom.Domain.GoogleHealth;
using Bloom.Domain.Users;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration.Convertors;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Configuration.Domain;

/// <summary>Tokens are encrypted at rest with Data Protection, like Strava's.</summary>
public class GoogleHealthConnectionConfiguration(IDataProtector? tokenProtector = null)
    : IEntityTypeConfiguration<GoogleHealthConnection>
{
    public void Configure(EntityTypeBuilder<GoogleHealthConnection> builder)
    {
        builder.ToTable("GoogleHealthConnections");

        builder.HasKey(c => c.Id);
        builder.Property(c => c.Id).ValueGeneratedNever();

        builder.Property(c => c.UserId).IsRequired();
        builder.Property(c => c.HealthUserId).IsRequired().HasMaxLength(GoogleHealthConnection.MaxHealthUserIdLength);
        builder.Property(c => c.AccessToken).IsRequired().HasMaxLength(4096);
        builder.Property(c => c.RefreshToken).IsRequired().HasMaxLength(4096);
        if (tokenProtector is not null)
        {
            var converter = new ProtectedTokenConverter(tokenProtector);
            builder.Property(c => c.AccessToken).HasConversion(converter);
            builder.Property(c => c.RefreshToken).HasConversion(converter);
        }
        builder.Property(c => c.ExpiresAt).IsRequired();
        builder.Property(c => c.ConnectedAt).IsRequired();
        builder.Property(c => c.LastSyncedAt).IsRequired(false);
        builder.Property(c => c.SubscriptionId).IsRequired(false).HasMaxLength(64);
        builder.Property(c => c.ExerciseMode).HasConversion<string>().HasMaxLength(16).HasDefaultValue(GoogleExerciseMode.Inbox);
        builder.Property(c => c.ExerciseMinMinutes).HasDefaultValue(20);
        builder.Property(c => c.ExerciseCategoryRules).HasMaxLength(100).HasDefaultValue(string.Empty);

        builder.HasIndex(c => c.UserId).IsUnique();
        builder.HasIndex(c => c.HealthUserId).IsUnique();

        builder.HasOne<User>()
            .WithMany()
            .HasForeignKey(c => c.UserId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
