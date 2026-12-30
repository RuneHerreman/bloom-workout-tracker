using Bloom.Application.ActivitySources;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.Routes;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Routes;

/// <param name="File">A FIT file as it came: bare, gzipped or in a zip.</param>
public sealed record ReadTrackFileInput(Stream File);

/// <param name="CanAdd">The file can go on this log: it has one cardio exercise, without a file of its own.</param>
/// <param name="SameFile">This very file is already on it.</param>
public sealed record TrackFileLogData(Guid WorkoutId, string Name, DateTime LoggedAt, bool CanAdd, bool SameFile);

/// <param name="File">The file in the form a log keeps it in: send it as an exercise's <c>gpxData</c>.</param>
/// <param name="ElapsedSeconds">Last point minus first.</param>
/// <param name="Polyline">Null for an activity without GPS.</param>
/// <param name="LoggedAs">Logs that may already be this activity; the ones that have this very file first.</param>
public sealed record ReadTrackFileOutput(
    string File, DateTime StartedAt, double DistanceM, double ElapsedSeconds, double? ElevationGainM, string? Polyline, IReadOnlyList<TrackFileLogData> LoggedAs);

/// <summary>
/// Reads a FIT file before it goes on a log: what is in it, and whether the activity is logged already, so it isn't logged twice. Saves nothing.
/// A file that can't be read is "unprocessable", with the reason.
/// </summary>
public class ReadTrackFile(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<ReadTrackFileInput, ReadTrackFileOutput>
{
    public async Task<ReadTrackFileOutput> Execute(ReadTrackFileInput input, CancellationToken ct = default)
    {
        await CardioModule.EnsureOn(uow, currentUser.UserId);
        try
        {
            var file = TrackUpload.Unpack(await TrackUpload.Receive(input.File, ct));
            var found = RouteAnalyzer.Analyze(FitTrack.Parse(file));
            var stored = TrackPayload.Store(file);
            var start = found.Stats.StartedAtUtc!.Value;
            var length = found.Stats.ElapsedSeconds ?? 0;
            return new ReadTrackFileOutput(stored, start, found.Stats.DistanceM, length, found.Stats.ElevationGainM, found.Polyline,
                await LoggedAs(stored, start, start.AddSeconds(length), ct));
        }
        catch (InvalidTrackException ex) { throw new RouteUnprocessableException(ex.Message); }
    }

    private async Task<IReadOnlyList<TrackFileLogData>> LoggedAs(string file, DateTime start, DateTime end, CancellationToken ct)
    {
        var userId = currentUser.UserId;
        var logs = uow.Repo<ILoggedWorkoutRepository>();
        // A log can be stamped with another time than its file (added to it days later), so the files' own clocks count too.
        var hash = WorkoutRouteSync.Hash(file);
        var recorded = (await uow.Repo<IActivityRouteRepository>().RecordedFrom(userId, WorkoutKinds.All, hash, start.AddDays(-1), end, ct))
            .Where(r => r.SourceHash == hash || r.StartedAtUtc!.Value.AddSeconds(r.ElapsedSeconds ?? 0) > start)
            .Select(r => r.WorkoutId).ToHashSet();
        var around = await logs.LoggedBetween(userId, WorkoutKinds.All, start - ActivityInbox.BeforeStart, end + ActivityInbox.AfterEnd, ct);
        var ids = around.Select(b => b.Id).Union(recorded).Select(id => EntityId.New<LoggedWorkoutId>(id)).ToList();
        if (ids.Count == 0) return [];

        var found = new List<TrackFileLogData>();
        foreach (var log in await logs.ByIds(userId, ids, ct))
        {
            var same = log.LoggedExercises.Any(e => e.GpxData == file);
            var known = recorded.Contains(log.Id.Value);
            // Without a cardio exercise that has (or can have) a track it is another activity, however close in time.
            if (!known && !(ActivityInbox.Overlaps(start, end, log.KnownTimeSpan()) && (log.CanTakeTrack || log.LoggedExercises.Any(e => e.GpxData is not null)))) continue;
            found.Add(new TrackFileLogData(log.Id.Value, log.Name, log.LoggedAt, log.CanTakeTrack && !same, same));
        }
        return [.. found.OrderByDescending(l => l.SameFile).ThenByDescending(l => l.CanAdd).ThenBy(l => (l.LoggedAt - start).Duration())];
    }
}
