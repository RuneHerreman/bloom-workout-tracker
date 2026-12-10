using System.Globalization;
using Bloom.Application.Contracts;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Microsoft.EntityFrameworkCore;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Queries;

/// <summary>
/// Flattens the sets out of the workouts' JSON in Postgres, so the GPX tracks stored next to them (megabytes each) never
/// leave the database.
/// </summary>
public class TrainingSetsQuery(QueryDbContext context) : ITrainingSetsQuery
{
    public async Task<IReadOnlyList<TrainingSetData>> Fetch(Guid userId, CancellationToken ct = default)
    {
        var rows = await context.Database.SqlQuery<SetRow>($"""
            SELECT w."Id" AS "WorkoutId", w."LoggedAt" AS "LoggedAt", (e->>'ExerciseId')::uuid AS "ExerciseId",
                   s->>'Type' AS "Type", s->>'Marker' AS "Marker", (s->>'Reps')::int AS "Reps",
                   (s->'Weight'->>'Value')::numeric AS "Weight", s->'Weight'->>'Unit' AS "WeightUnit",
                   (s->>'Rir')::int AS "Rir",
                   (s->'Distance'->>'Value')::numeric AS "Distance", s->'Distance'->>'Unit' AS "DistanceUnit",
                   s->>'Duration' AS "Duration"
            FROM "LoggedWorkouts" w
            CROSS JOIN LATERAL jsonb_array_elements(w."LoggedExercises") e
            CROSS JOIN LATERAL jsonb_array_elements(e->'Sets') s
            WHERE w."UserId" = {userId}
            ORDER BY w."LoggedAt", (e->>'Order')::int, (s->>'Order')::int
            """).ToListAsync(ct);

        return rows.Select(r => new TrainingSetData(
            r.WorkoutId,
            DateTime.SpecifyKind(r.LoggedAt, DateTimeKind.Utc),
            r.ExerciseId,
            Enum.Parse<ExerciseType>(r.Type),
            r.Marker is null ? null : Enum.Parse<SetMarker>(r.Marker),
            r.Reps,
            r.Weight,
            r.WeightUnit is null ? null : Enum.Parse<WeightUnit>(r.WeightUnit),
            r.Rir,
            r.Distance,
            r.DistanceUnit is null ? null : Enum.Parse<DistanceUnit>(r.DistanceUnit),
            r.Duration is null ? null : TimeSpan.Parse(r.Duration, CultureInfo.InvariantCulture))).ToList();
    }

    private sealed record SetRow(
        Guid WorkoutId, DateTime LoggedAt, Guid ExerciseId, string Type, string? Marker, int? Reps,
        decimal? Weight, string? WeightUnit, int? Rir, decimal? Distance, string? DistanceUnit, string? Duration);
}
