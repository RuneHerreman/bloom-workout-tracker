using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.Users;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Configuration.Domain;

public class LoggedWorkoutConfiguration : IEntityTypeConfiguration<LoggedWorkout>
{
    public void Configure(EntityTypeBuilder<LoggedWorkout> builder)
    {
        builder.ToTable("LoggedWorkouts");

        builder.HasKey(lw => lw.Id);
        builder.Property(lw => lw.Id).ValueGeneratedNever();
        // Postgres' own row version: a save based on an older row fails instead of undoing what came in between (#364).
        builder.Property<uint>("xmin").IsRowVersion();

        builder.Property(lw => lw.UserId).IsRequired();
        builder.Property(lw => lw.LoggedAt).IsRequired();
        builder.Property(lw => lw.Name).IsRequired();
        builder.Property(lw => lw.Note).IsRequired(false);
        builder.Property(lw => lw.SessionRpe).IsRequired(false);
        // The peak arrays read and write through their properties: the backing fields are null for a recording made
        // before peaks existed, and EF would otherwise save that null into a required collection.
        builder.ComplexProperty(lw => lw.Activity, a =>
        {
            a.ToJson();
            a.PrimitiveCollection(x => x.PeakExerciseOrders).UsePropertyAccessMode(PropertyAccessMode.Property);
            a.PrimitiveCollection(x => x.PeakSetOrders).UsePropertyAccessMode(PropertyAccessMode.Property);
            a.PrimitiveCollection(x => x.PeakSeconds).UsePropertyAccessMode(PropertyAccessMode.Property);
        });
        builder.Property(lw => lw.ExternalId).IsRequired(false).HasMaxLength(100);
        builder.Property(lw => lw.ClientId).IsRequired(false);
        builder.Property(lw => lw.TemplateId).IsRequired(false);
        builder.Property(lw => lw.StartedAt).IsRequired(false);
        builder.Property(lw => lw.EndedAt).IsRequired(false);
        builder.Property(lw => lw.Kind).HasConversion<string>().HasMaxLength(16).HasDefaultValue(WorkoutKind.Workout);
        builder.HasIndex(lw => lw.UserId);
        // One workout per client-made id and user: the guarantee behind retried offline syncs. Rows without one are free.
        builder.HasIndex(lw => new { lw.UserId, lw.ClientId })
            .IsUnique()
            .HasFilter("\"ClientId\" IS NOT NULL");
        // One workout per imported activity and user: two imports racing past the "already there?" check can't both save it.
        builder.HasIndex(lw => new { lw.UserId, lw.ExternalId })
            .IsUnique()
            .HasFilter("\"ExternalId\" IS NOT NULL");

        builder.HasOne<User>()
            .WithMany()
            .HasForeignKey(lw => lw.UserId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.OwnsMany(lw => lw.LoggedExercises, leBuilder =>
        {
            leBuilder.ToJson();

            leBuilder.Property(le => le.Id).IsRequired();
            leBuilder.Property(le => le.ExerciseId).IsRequired();
            leBuilder.Property(le => le.Order).IsRequired();
            leBuilder.Property(le => le.GpxData).IsRequired(false);
            leBuilder.Property(le => le.Note).IsRequired(false);
            leBuilder.Property(le => le.Gear);
            leBuilder.OwnsOne(le => le.Group, g =>
            {
                g.Property(p => p.Letter);
                g.Property(p => p.Position);
            });

            leBuilder.OwnsMany(le => le.Sets, sets =>
            {
                sets.Property(s => s.Id).IsRequired();
                sets.Property(s => s.Type).HasConversion<string>().IsRequired();
                sets.Property(s => s.Order).IsRequired();
                sets.Property(s => s.Marker).HasConversion<string>().IsRequired(false);

                sets.Property(x => x.Duration).IsRequired(false);
                sets.Property(x => x.Reps).IsRequired(false);
                sets.Property(x => x.Rir).IsRequired(false);

                sets.OwnsOne(x => x.Distance, d =>
                {
                    d.Property(p => p.Value);
                    d.Property(p => p.Unit).HasConversion<string>();
                });

                sets.OwnsOne(x => x.Weight, w =>
                {
                    w.Property(p => p.Value);
                    w.Property(p => p.Unit).HasConversion<string>();
                });

            });
        });
    }
}
