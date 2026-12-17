using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.Routes;
using Bloom.Domain.Users;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Configuration.Domain;

public class ActivityRouteConfiguration : IEntityTypeConfiguration<ActivityRoute>
{
    public void Configure(EntityTypeBuilder<ActivityRoute> builder)
    {
        builder.ToTable("ActivityRoutes");

        builder.HasKey(r => r.Id);
        builder.Property(r => r.Id).ValueGeneratedNever();

        builder.Property(r => r.UserId).IsRequired();
        builder.Property(r => r.LoggedWorkoutId).IsRequired();
        builder.Property(r => r.ExerciseOrder).HasDefaultValue(0);
        builder.Property(r => r.Sport).HasMaxLength(200).IsRequired();
        builder.Property(r => r.StartedAt).IsRequired();
        builder.Property(r => r.Status).HasConversion<string>().HasMaxLength(16).IsRequired();
        builder.Property(r => r.FailureReason).HasMaxLength(ActivityRoute.MaxFailureReasonLength).IsRequired(false);
        builder.Property(r => r.SourceHash).HasMaxLength(64).IsRequired();
        builder.Property(r => r.Version).IsRequired();
        builder.Property(r => r.ProcessedAt).IsRequired();
        builder.Property(r => r.HeartRateSource).HasConversion<string>().HasMaxLength(32).IsRequired(false);
        builder.Property(r => r.HeartRateLookedUpAt).IsRequired(false);
        // The encoded polyline is small (at most ~200 points) and is what the heatmap lists load.
        builder.Property(r => r.Polyline).IsRequired(false);

        // Summary numbers as plain columns, so they can be filtered and sorted in SQL later (PRs, best efforts).
        builder.ComplexProperty(r => r.Stats, stats =>
        {
            stats.Property(s => s.DistanceM);
            stats.Property(s => s.ElapsedSeconds);
            stats.Property(s => s.MovingSeconds);
            stats.Property(s => s.ElevationGainM);
            stats.Property(s => s.ElevationLossM);
            stats.Property(s => s.AvgHr);
            stats.Property(s => s.MaxHr);
            stats.Property(s => s.AvgCadence);
            stats.Property(s => s.AvgPowerW);
            stats.Property(s => s.StartedAtUtc);
        });

        // The streams are only ever read whole, for one route: one jsonb document, never loaded by list queries.
        builder.ComplexProperty(r => r.Streams, streams => streams.ToJson());

        // Moving time per heart-rate zone, with the bounds it was counted with; small, and queried by fingerprint.
        builder.ComplexProperty(r => r.ZoneTimes, zones => zones.ToJson());

        // The fastest stretches (a handful of small records), kept with the algorithm version that found them.
        builder.ComplexProperty(r => r.BestEfforts, best => best.ToJson());

        builder.ComplexProperty(r => r.Weather, weather => weather.ToJson());
        builder.Property(r => r.WeatherLookedUpAt).IsRequired(false);

        // One route per workout: the guarantee behind re-runnable processing, even if two runs race.
        builder.HasIndex(r => new { r.LoggedWorkoutId, r.ExerciseOrder }).IsUnique();
        builder.HasIndex(r => new { r.UserId, r.StartedAt });

        builder.HasOne<LoggedWorkout>()
            .WithMany()
            .HasForeignKey(r => r.LoggedWorkoutId)
            .OnDelete(DeleteBehavior.Cascade);
        builder.HasOne<User>()
            .WithMany()
            .HasForeignKey(r => r.UserId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
