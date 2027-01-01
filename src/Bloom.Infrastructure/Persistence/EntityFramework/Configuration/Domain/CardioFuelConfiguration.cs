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
            r.Property(x => x.Transition1Minutes);
            r.Property(x => x.Transition2Minutes);
            r.Property(x => x.SwimKm);
            r.Property(x => x.BikeKm);
            r.Property(x => x.RunKm);
            r.Property(x => x.Effort);
            r.OwnsOne(x => x.Course, c =>
            {
                c.Property(x => x.LengthM);
                c.PrimitiveCollection(x => x.HeightsM);
            });
            r.OwnsOne(x => x.Result, s =>
            {
                s.Property(x => x.Seconds);
                s.Property(x => x.SwimSeconds);
                s.Property(x => x.Transition1Seconds);
                s.Property(x => x.BikeSeconds);
                s.Property(x => x.Transition2Seconds);
                s.Property(x => x.RunSeconds);
                s.Property(x => x.Feel);
                s.Property(x => x.WorkoutId);
            });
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
