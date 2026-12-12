using Bloom.Domain.ActivitySources;
using Bloom.Domain.Users;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration.Convertors;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Configuration.Domain;

public class ActivitySourceConnectionConfiguration(IDataProtector? tokenProtector = null)
    : IEntityTypeConfiguration<ActivitySourceConnection>
{
    /// <summary>Data Protection purpose of the tokens. Named before connections were source-agnostic; changing it makes stored tokens unreadable.</summary>
    public const string TokenPurpose = "Strava.Tokens";

    public void Configure(EntityTypeBuilder<ActivitySourceConnection> builder)
    {
        builder.ToTable("ActivitySourceConnections");

        builder.HasKey(c => c.Id);
        builder.Property(c => c.Id).ValueGeneratedNever();

        builder.Property(c => c.UserId).IsRequired();
        builder.Property(c => c.Source).IsRequired().HasMaxLength(50);
        builder.Property(c => c.ExternalAccountId).IsRequired().HasMaxLength(200);
        builder.Property(c => c.AccessToken).IsRequired().HasMaxLength(2048);
        builder.Property(c => c.RefreshToken).IsRequired().HasMaxLength(2048);

        if (tokenProtector is not null)
        {
            var converter = new ProtectedTokenConverter(tokenProtector);
            builder.Property(c => c.AccessToken).HasConversion(converter);
            builder.Property(c => c.RefreshToken).HasConversion(converter);
        }
        builder.Property(c => c.ExpiresAt).IsRequired();
        builder.Property(c => c.AccountName).IsRequired().HasMaxLength(200);
        builder.Property(c => c.ConnectedAt).IsRequired();
        builder.Property(c => c.LastSyncedAt).IsRequired(false);
        builder.Property(c => c.SyncedThrough).IsRequired(false);

        builder.HasIndex(c => new { c.UserId, c.Source }).IsUnique();
        builder.HasIndex(c => new { c.Source, c.ExternalAccountId }).IsUnique();

        builder.HasOne<User>()
            .WithMany()
            .HasForeignKey(c => c.UserId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
