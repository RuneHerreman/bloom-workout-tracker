using Bloom.Application.Contracts;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Microsoft.EntityFrameworkCore;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Queries;

public class EnergyWorkoutsQuery(QueryDbContext context) : IEnergyWorkoutsQuery
{
    public async Task<IReadOnlyList<EnergyWorkoutData>> Fetch(Guid userId, WorkoutKinds kinds, DateTime from, DateTime to, CancellationToken ct = default)
    {
        var mine = context.LoggedWorkouts(kinds).Where(l => l.UserId == userId && l.LoggedAt >= from && l.LoggedAt < to);
        var workouts = await mine
            .Select(l => new
            {
                l.Id,
                l.LoggedAt,
                RecordedSeconds = (int?)l.Activity!.ElapsedSeconds,
                AvgHeartRate = l.Activity.AvgHeartRate,
                RecordedKcal = l.Activity.Kcal,
                Length = l.EndedAt - l.StartedAt,
            }).ToListAsync(ct);
        // Picked out by the database, so the GPX files inside the exercises are never read.
        var sets = await (
            from l in mine
            from e in l.LoggedExercises
            from s in e.Sets
            select new
            {
                l.Id,
                e.ExerciseId,
                s.Type,
                s.Duration,
                DistanceValue = (decimal?)s.Distance!.Value,
                DistanceUnit = (DistanceUnit?)s.Distance.Unit,
            }).ToListAsync(ct);

        var cardioIds = sets.Where(s => s.Type == ExerciseType.Cardio).Select(s => s.ExerciseId).Distinct().ToList();
        var exercises = await context.Exercises.Where(e => cardioIds.Contains(e.Id)).ToDictionaryAsync(e => e.Id, ct);
        var byWorkout = sets.ToLookup(s => s.Id);

        return [.. workouts.Select(w => new EnergyWorkoutData(
            w.Id, w.LoggedAt,
            byWorkout[w.Id].Count(s => s.Type != ExerciseType.Cardio),
            [.. byWorkout[w.Id].Where(s => s.Type == ExerciseType.Cardio).GroupBy(s => s.ExerciseId).Select(g =>
            {
                var seconds = g.Sum(s => s.Duration?.TotalSeconds ?? 0);
                var metres = g.Sum(s => s.DistanceValue is { } d && s.DistanceUnit is { } unit
                    ? (double)d * (unit == DistanceUnit.Miles ? 1609.344 : 1000)
                    : 0);
                var exercise = exercises.GetValueOrDefault(g.Key);
                return new EnergyCardioData(exercise?.Name ?? "", seconds > 0 ? seconds : null, metres > 0 ? metres : null,
                    Discipline: Enum.TryParse<CardioDiscipline>(exercise?.Discipline, out var discipline) ? discipline : null);
            })],
            w.RecordedSeconds, w.AvgHeartRate, w.RecordedKcal, w.Length))];
    }
}
