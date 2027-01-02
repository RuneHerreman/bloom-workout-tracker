using Bloom.Domain.ActivitySources;
using Bloom.Domain.Users;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration.Convertors;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Configuration.Domain;

public class ActivitySourceConnectionConfiguration(IDataProtector? tokenProtector = null, IDataProtector? legacyGoogleProtector = null)
    : IEntityTypeConfiguration<ActivitySourceConnection>
{
    /// <summary>Data Protection purpose of the tokens. Named before connections were source-agnostic; changing it makes stored tokens unreadable.</summary>
    public const string TokenPurpose = "Strava.Tokens";
    /// <summary>Google Health tokens were encrypted under their own purpose before it became a source; they stay readable and are re-encrypted on the next save.</summary>
    public const string LegacyGoogleTokenPurpose = "GoogleHealth.Tokens";

    public void Configure(EntityTypeBuilder<ActivitySourceConnection> builder)
    {
        builder.ToTable("ActivitySourceConnections");

        builder.HasKey(c => c.Id);
        builder.Property(c => c.Id).ValueGeneratedNever();

        builder.Property(c => c.UserId).IsRequired();
        builder.Property(c => c.Source).IsRequired().HasMaxLength(50);
        builder.Property(c => c.ExternalAccountId).IsRequired().HasMaxLength(200);
        builder.Property(c => c.AccessToken).IsRequired().HasMaxLength(4096);
        builder.Property(c => c.RefreshToken).IsRequired().HasMaxLength(4096);

        if (tokenProtector is not null)
        {
            var converter = new ProtectedTokenConverter(tokenProtector, legacyGoogleProtector);
            builder.Property(c => c.AccessToken).HasConversion(converter);
            builder.Property(c => c.RefreshToken).HasConversion(converter);
        }
        builder.Property(c => c.ExpiresAt).IsRequired();
        builder.Property(c => c.AccountName).IsRequired().HasMaxLength(200);
        builder.Property(c => c.ConnectedAt).IsRequired();
        builder.Property(c => c.LastSyncedAt).IsRequired(false);
        builder.Property(c => c.HealthSyncedAt).IsRequired(false);
        builder.Property(c => c.ReconnectEmailSentAt).IsRequired(false);
        builder.Property(c => c.PublishProblem).HasConversion<string>().HasMaxLength(16);
        builder.Property(c => c.SleepStagesBackfilled).HasDefaultValue(false);
        builder.Property(c => c.ActiveMinutesBackfilled).HasDefaultValue(false);
        builder.Property(c => c.SyncedThrough).IsRequired(false);
        builder.Property(c => c.SubscriptionId).IsRequired(false).HasMaxLength(64);
        // No database default: Inbox is the enum's zero, so EF would take it for "not set" and the default would win.
        builder.Property(c => c.InboxMode).HasConversion<string>().HasMaxLength(16);
        builder.Property(c => c.InboxMinMinutes).HasDefaultValue(0);
        builder.Property(c => c.InboxReviewOverlaps).HasDefaultValue(false);
        builder.Property(c => c.InboxCategoryRules).HasMaxLength(100).HasDefaultValue(string.Empty);
        builder.Property(c => c.EverydayRules).HasColumnType("jsonb").HasConversion(EverydayRulesJson.Converter, EverydayRulesJson.Comparer).HasDefaultValueSql("'[]'::jsonb");
        builder.Property(c => c.EverydayAnswered).HasMaxLength(100).HasDefaultValue(string.Empty);

        builder.HasIndex(c => new { c.UserId, c.Source }).IsUnique();
        builder.HasIndex(c => new { c.Source, c.ExternalAccountId }).IsUnique();

        builder.HasOne<User>()
            .WithMany()
            .HasForeignKey(c => c.UserId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
