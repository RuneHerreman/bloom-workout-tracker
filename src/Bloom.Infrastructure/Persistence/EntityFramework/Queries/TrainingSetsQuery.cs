using Bloom.Application;
using Bloom.Application.Contracts;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Microsoft.EntityFrameworkCore;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Queries;

/// <remarks>
/// Scoped (one per request or job run), and it keeps what it read for that scope: the Insights overview runs five
/// series over the same history, which would otherwise read every set the user ever logged five times. Nothing writes
/// sets and reads them back in one scope.
/// </remarks>
public class TrainingSetsQuery(QueryDbContext context) : ITrainingSetsQuery
{
    private readonly Dictionary<(Guid UserId, WorkoutKinds Kinds, DateTime? From), Task<IReadOnlyList<TrainingSetData>>> _read = [];

    public Task<IReadOnlyList<TrainingSetData>> Fetch(Guid userId, WorkoutKinds kinds, DateTime? from, CancellationToken ct = default)
    {
        if (_read.TryGetValue((userId, kinds, from), out var read) && !read.IsFaulted && !read.IsCanceled)
            return read;
        return _read[(userId, kinds, from)] = Read(userId, kinds, from, ct);
    }

    private async Task<IReadOnlyList<TrainingSetData>> Read(Guid userId, WorkoutKinds kinds, DateTime? from, CancellationToken ct)
    {
        // Picked out by the database, so the GPX files inside the exercises are never read.
        var sets = await (
            from l in context.LoggedWorkouts(kinds)
            where l.UserId == userId && (@from == null || l.LoggedAt >= @from)
            from e in l.LoggedExercises
            from s in e.Sets
            select new
            {
                l.Id,
                l.LoggedAt,
                l.SessionRpe,
                e.ExerciseId,
                s.Type,
                s.Marker,
                s.Reps,
                s.Rir,
                s.Duration,
                WeightValue = (decimal?)s.Weight!.Value,
                WeightUnit = (WeightUnit?)s.Weight.Unit,
                DistanceValue = (decimal?)s.Distance!.Value,
                DistanceUnit = (DistanceUnit?)s.Distance.Unit,
            }).ToListAsync(ct);

        var loads = await BodyweightLoads.For(context, [userId], ct);
        var zone = LocalDays.Zone(await context.Users.Where(u => u.Id == userId).Select(u => EF.Property<string?>(u, "TimeZone")).FirstOrDefaultAsync(ct));

        return [.. sets.OrderBy(s => s.LoggedAt).Select(s =>
        {
            var weight = s.WeightValue is { } w && s.WeightUnit is { } wu ? new WeightData { Value = w, Unit = wu } : null;
            return new TrainingSetData(
            s.Id, s.LoggedAt, s.ExerciseId, s.Type, s.Marker, s.Reps, s.Rir,
            weight,
            s.DistanceValue is { } d && s.DistanceUnit is { } du ? new DistanceData { Value = d, Unit = du } : null,
            s.Duration,
            loads.Kg(userId, s.ExerciseId, s.LoggedAt, weight),
            LocalDays.Of(s.LoggedAt, zone),
            s.SessionRpe);
        })];
    }
}
