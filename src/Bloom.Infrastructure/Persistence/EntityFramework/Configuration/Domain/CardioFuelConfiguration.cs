using Bloom.Domain.CardioFueling;
using Bloom.Domain.Users;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Configuration.Domain;

public class CardioFuelConfiguration : IEntityTypeConfiguration<CardioFuel>
{
    public void Configure(EntityTypeBuilder<CardioFuel> builder)
    {
        builder.ToTable("CardioFuel");

        builder.HasKey(f => f.Id);
        builder.Property(f => f.Id).ValueGeneratedNever();

        builder.Property(f => f.UserId).IsRequired();
        builder.Property(f => f.LimitGramsPerHour).IsRequired();
        builder.Property(f => f.LimitSetAt);

        builder.OwnsMany(f => f.Races, r =>
        {
            r.ToJson();
            r.Property(x => x.Id);
            r.Property(x => x.Name);
            r.Property(x => x.Date);
            r.Property(x => x.StartTime);
            r.Property(x => x.Sport);
            r.Property(x => x.DistanceKm);
            r.Property(x => x.Minutes);
            r.Property(x => x.SwimMinutes);
            r.Property(x => x.BikeMinutes);
        });
        builder.OwnsMany(f => f.Intakes, i =>
        {
            i.ToJson();
            i.Property(x => x.WorkoutId);
            i.Property(x => x.At);
            i.Property(x => x.Minutes);
            i.Property(x => x.Grams);
            i.Property(x => x.Stomach);
        });

        builder.HasIndex(f => f.UserId).IsUnique();

        builder.HasOne<User>()
            .WithMany()
            .HasForeignKey(f => f.UserId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
