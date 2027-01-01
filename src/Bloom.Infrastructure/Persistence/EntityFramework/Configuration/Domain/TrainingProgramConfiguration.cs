using Bloom.Domain.TrainingPrograms;
using Bloom.Domain.Users;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Configuration.Domain;

public class TrainingProgramConfiguration : IEntityTypeConfiguration<TrainingProgram>
{
    public void Configure(EntityTypeBuilder<TrainingProgram> builder)
    {
        builder.ToTable("TrainingPrograms");

        builder.HasKey(p => p.Id);
        builder.Property(p => p.Id).ValueGeneratedNever();

        builder.Property(p => p.UserId).IsRequired();
        builder.Property(p => p.Name).HasMaxLength(TrainingProgram.MaxNameLength).IsRequired();
        builder.Property(p => p.CreatedAt).IsRequired();

        builder.OwnsMany(p => p.Days, d =>
        {
            d.ToJson();
            d.Property(x => x.Weekday);
            d.Property(x => x.TemplateId);
            d.Property(x => x.LongRun);
            d.Property(x => x.FuelRehearsal);
            d.Property(x => x.LighterLegs);
        });
        builder.OwnsMany(p => p.Weeks, w =>
        {
            w.ToJson();
            w.Property(x => x.Rir);
            w.Property(x => x.RepsDelta);
            w.Property(x => x.SetDelta);
            w.Property(x => x.Deload);
            w.Property(x => x.CardioKm);
            w.OwnsMany(x => x.Distances, d =>
            {
                d.Property(x => x.Weekday);
                d.Property(x => x.Km);
            });
        });
        builder.OwnsMany(p => p.Changes, c =>
        {
            c.ToJson();
            c.Property(x => x.Date);
            c.Property(x => x.To);
            c.Property(x => x.Sick);
        });
        builder.OwnsMany(p => p.Shifts, s =>
        {
            s.ToJson();
            s.Property(x => x.From);
            s.Property(x => x.Weeks);
        });

        builder.OwnsMany(p => p.Links, l =>
        {
            l.ToJson();
            l.Property(x => x.Date);
            l.Property(x => x.WorkoutId);
        });

        builder.HasIndex(p => p.UserId);

        builder.HasOne<User>()
            .WithMany()
            .HasForeignKey(p => p.UserId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
