using Bloom.Application.Contracts;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Microsoft.EntityFrameworkCore;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Queries;

internal static class LoggedWorkoutsWithoutTracksExtensions
{
    // The GPS files live inside the exercises JSON, so they are taken out by the database: each exercise loses GpxData and
    // gains HasTrack. Order is kept, as EF tells owned JSON entries apart by position. A column added to
    // LoggedWorkoutData has to be added here too.
    private const string Sql = """
        SELECT l."Id", l."UserId", l."LoggedAt", l."Name", l."Note", l."SessionRpe", l."ExternalId", l."Activity", l."TemplateId", l."StartedAt", l."EndedAt",
            (SELECT coalesce(jsonb_agg((x.exercise - 'GpxData')
                        || jsonb_build_object('HasTrack', coalesce(x.exercise ->> 'GpxData', '') <> '') ORDER BY x.position), '[]'::jsonb)
             FROM jsonb_array_elements(l."LoggedExercises") WITH ORDINALITY AS x(exercise, position)) AS "LoggedExercises"
        FROM "LoggedWorkouts" AS l
        """;

    /// <summary>Every logged workout, ready to filter like the table, with the GPS files left in the database.</summary>
    public static IQueryable<LoggedWorkoutData> LoggedWorkoutsWithoutTracks(this QueryDbContext context) =>
        context.LoggedWorkouts.FromSqlRaw(Sql);
}
