using Bloom.Application.Contracts;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Microsoft.EntityFrameworkCore;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Queries;

/// <summary>
/// The only way the query side reads logged workouts: each read says which <see cref="WorkoutKinds"/> it wants (#392), so
/// everyday logs never end up in a workout count by accident (tested: <c>LoggedWorkoutReadTests</c>).
/// </summary>
internal static class LoggedWorkoutReads
{
    // The GPS files live inside the exercises JSON, so they are taken out by the database: each exercise loses GpxData and
    // gains HasTrack. Order is kept, as EF tells owned JSON entries apart by position. A column added to
    // LoggedWorkoutData has to be added here too.
    private const string Sql = """
        SELECT l."Id", l."UserId", l."LoggedAt", l."Name", l."Note", l."SessionRpe", l."ExternalId", l."Activity", l."TemplateId", l."StartedAt", l."EndedAt", l."Kind",
            (SELECT coalesce(jsonb_agg((x.exercise - 'GpxData')
                        || jsonb_build_object('HasTrack', coalesce(x.exercise ->> 'GpxData', '') <> '') ORDER BY x.position), '[]'::jsonb)
             FROM jsonb_array_elements(l."LoggedExercises") WITH ORDINALITY AS x(exercise, position)) AS "LoggedExercises"
        FROM "LoggedWorkouts" AS l
        """;

    /// <summary>The logs of these kinds. Loading whole rows brings the GPS files along: project, or use <see cref="LoggedWorkoutsWithoutTracks"/>.</summary>
    public static IQueryable<LoggedWorkoutData> LoggedWorkouts(this QueryDbContext context, WorkoutKinds kinds) =>
        context.Set<LoggedWorkoutData>().Of(kinds);

    /// <summary>The logs of these kinds, ready to filter like the table, with the GPS files left in the database.</summary>
    public static IQueryable<LoggedWorkoutData> LoggedWorkoutsWithoutTracks(this QueryDbContext context, WorkoutKinds kinds) =>
        context.Set<LoggedWorkoutData>().FromSqlRaw(Sql).Of(kinds);

    private static IQueryable<LoggedWorkoutData> Of(this IQueryable<LoggedWorkoutData> logs, WorkoutKinds kinds) =>
        kinds.Only() is { } kind ? logs.Where(l => l.Kind == kind) : logs;
}
