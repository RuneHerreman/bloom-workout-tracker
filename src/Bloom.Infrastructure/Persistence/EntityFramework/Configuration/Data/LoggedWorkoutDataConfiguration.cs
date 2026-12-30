using Bloom.Application.Contracts;
using Bloom.Domain.LoggedWorkouts.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Configuration.Data;

public class LoggedWorkoutDataConfiguration : IEntityTypeConfiguration<LoggedWorkoutData>
{
    public void Configure(EntityTypeBuilder<LoggedWorkoutData> builder)
    {
        builder.ToTable("LoggedWorkouts");

        builder.HasKey(l => l.Id);
        builder.Property(l => l.Id).ValueGeneratedNever();

        builder.Property(l => l.UserId).IsRequired();
        builder.Property(l => l.LoggedAt).IsRequired();
        builder.Property(l => l.Name).IsRequired();
        builder.Property(l => l.Note).IsRequired(false);
        builder.Property(l => l.SessionRpe).IsRequired(false);
        builder.Property(l => l.ExternalId).IsRequired(false);
        builder.OwnsOne(l => l.Activity, a => a.ToJson());
        builder.Property(l => l.TemplateId).IsRequired(false);
        builder.Property(l => l.StartedAt).IsRequired(false);
        builder.Property(l => l.EndedAt).IsRequired(false);
        builder.Property(l => l.Kind).HasConversion<string>().IsRequired();

        builder.OwnsMany(l => l.LoggedExercises, exercises =>
        {
            exercises.ToJson();

            exercises.Property(e => e.Id).IsRequired();
            exercises.Property(e => e.ExerciseId).IsRequired();
            exercises.Property(e => e.Order).IsRequired();
            exercises.Property(e => e.GpxData).IsRequired(false);
            exercises.Property(e => e.HasTrack);
            exercises.Property(e => e.Note).IsRequired(false);
            exercises.Property(e => e.Gear);
            exercises.OwnsOne(e => e.Group, g =>
            {
                g.Property(p => p.Letter);
                g.Property(p => p.Position);
            });

            exercises.OwnsMany(e => e.Sets, sets =>
            {
                sets.Property(s => s.Id).IsRequired();
                sets.Property(s => s.Type).HasConversion<string>().IsRequired();
                sets.Property(s => s.Order).IsRequired();
                sets.Property(s => s.Marker).HasConversion<string>().IsRequired(false);

                sets.Property(s => s.Duration).IsRequired(false);
                sets.Property(s => s.Reps).IsRequired(false);
                sets.Property(s => s.Rir).IsRequired(false);
                sets.Ignore(s => s.LoadKg);
                sets.Ignore(s => s.TotalKg);

                sets.OwnsOne(s => s.Distance, d =>
                {
                    d.Property(p => p.Value);
                    d.Property(p => p.Unit).HasConversion<string>();
                });

                sets.OwnsOne(s => s.Weight, w =>
                {
                    w.Property(p => p.Value);
                    w.Ignore(p => p.Kg);
                    w.Property(p => p.Unit).HasConversion<string>();
                });
            });
        });
    }
}
