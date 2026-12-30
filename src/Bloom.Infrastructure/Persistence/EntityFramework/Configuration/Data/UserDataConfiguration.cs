using Bloom.Application.Contracts;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration.Convertors;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Configuration.Data;

public class UserDataConfiguration : IEntityTypeConfiguration<UserData>
{
    public void Configure(EntityTypeBuilder<UserData> builder)
    {
        builder.ToTable("Users");

        builder.HasKey(u => u.Id);
        builder.Property(u => u.Id).ValueGeneratedNever();

        builder.Property(u => u.Email).IsRequired();
        builder.Property(u => u.Username).IsRequired(false);
        builder.Property(u => u.FirstName).IsRequired();
        builder.Property(u => u.LastName).IsRequired();
        builder.Property(u => u.Weight).HasColumnType("numeric(5,2)").IsRequired(false);
        builder.Property(u => u.Height).IsRequired(false);
        builder.Property(u => u.ActiveDays).IsRequired();
        builder.Property(u => u.BirthDate).IsRequired(false);
        builder.Property(u => u.TechnicalPoints);
        builder.Property(u => u.Gear).HasColumnType("jsonb");
        builder.Property(u => u.GearIcons).IsJsonObject();
        builder.Property(u => u.GearLimits).IsJsonObject();
        builder.Property(u => u.ShowOnLeaderboard).IsRequired();
        builder.Property(u => u.Sex).HasMaxLength(16).IsRequired(false);
        // Read as a shadow property: the zone only sets which day a workout falls on, it isn't part of the record.
        builder.Property<string?>("TimeZone").HasMaxLength(64).IsRequired(false);
        builder.Property<string?>("Language").HasMaxLength(8).IsRequired(false);
    }
}
