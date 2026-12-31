using Bloom.Domain.Users;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration.Convertors;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Configuration.Domain;

public class UserConfiguration : IEntityTypeConfiguration<User>
{
    public void Configure(EntityTypeBuilder<User> builder)
    {
        builder.ToTable("Users");

        builder.HasKey(u => u.Id);
        builder.Property(u => u.Id).ValueGeneratedNever();
        // Postgres' own row version: a save based on an older row fails instead of undoing what came in between (#364).
        builder.Property<uint>("xmin").IsRowVersion();

        builder.Property(u => u.Username).IsRequired(false);
        builder.Property(u => u.Email).IsRequired();
        builder.HasIndex(u => u.Email).IsUnique();
        builder.Property(u => u.HashedPassword).IsRequired();
        builder.Property(u => u.FirstName).IsRequired();
        builder.Property(u => u.LastName).IsRequired();
        builder.Property(u => u.Weight).HasColumnType("numeric(5,2)").IsRequired(false);
        builder.Property(u => u.Height).IsRequired(false);
        builder.Property(u => u.TimeZone).HasMaxLength(User.MaxTimeZoneLength);
        builder.Property(u => u.Language).HasMaxLength(User.MaxLanguageLength);
        builder.Property(u => u.ActiveDays).IsRequired();
        builder.Property(u => u.BirthDate).IsRequired(false);
        builder.Property(u => u.TechnicalPoints);
        builder.Property(u => u.Gear).HasColumnType("jsonb");
        builder.Property(u => u.GearIcons).IsJsonObject();
        builder.Property(u => u.GearLimits).IsJsonObject();
        // No HasDefaultValue: with a bool the CLR default (false) would be treated as
        // "unset" and silently replaced by the DB default. Existing rows are backfilled
        // to true by the AddLeaderboardVisibility migration instead.
        builder.Property(u => u.ShowOnLeaderboard).IsRequired();
        builder.Property(u => u.Sex).HasConversion<string>().HasMaxLength(16).IsRequired(false);
        // The five heart-rate zones as one small JSON object; null until the user sets them.
        builder.Property(u => u.HeartRateZones)
            .HasColumnType("jsonb")
            .HasConversion(HeartRateZonesJson.Converter, HeartRateZonesJson.Comparer)
            .IsRequired(false);
        // Every setting as one JSON object; settings missing from a row read as their default.
        builder.Property(u => u.Preferences)
            .HasColumnType("jsonb")
            .HasConversion(PreferencesJson.Converter, PreferencesJson.Comparer)
            .HasDefaultValueSql("'{}'::jsonb")
            .IsRequired();
    }
}
