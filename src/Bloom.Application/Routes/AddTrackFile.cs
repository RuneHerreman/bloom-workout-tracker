using Bloom.Application.Contracts.Ports;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Routes;

/// <param name="File">The file as <see cref="ReadTrackFile"/> gave it back.</param>
public sealed record AddTrackFileInput(Guid WorkoutId, string File);

/// <param name="Added">False: the log already had this very file, and nothing changed.</param>
public sealed record AddTrackFileOutput(Guid WorkoutId, bool Added);

/// <summary>
/// Puts a track file on a log that is there already, instead of logging the activity again. It goes on the log's one cardio exercise, fills in the
/// time and distance that are missing there, and never replaces a file. The same file twice changes nothing the second time.
/// </summary>
public class AddTrackFile(IUnitOfWork uow, ICurrentUser currentUser, WorkoutRouteSync routes) : IUseCase<AddTrackFileInput, AddTrackFileOutput>
{
    public async Task<AddTrackFileOutput> Execute(AddTrackFileInput input, CancellationToken ct = default)
    {
        await CardioModule.EnsureOn(uow, currentUser.UserId);
        var logs = uow.Repo<ILoggedWorkoutRepository>();
        var found = await logs.ById(EntityId.New<LoggedWorkoutId>(input.WorkoutId));
        if (!found.HasValue || found.Value.UserId != currentUser.UserId)
            throw new LoggedWorkoutNotFoundException($"LoggedWorkout not found | Id: {input.WorkoutId}");
        var log = found.Value;
        if (log.LoggedExercises.Any(e => e.GpxData == input.File)) return new AddTrackFileOutput(input.WorkoutId, false);

        // A saved log keeps a file it can't read; this is only about the file, so then there is nothing to save.
        RouteAnalysis track;
        try { track = RouteAnalyzer.Analyze(TrackPayload.Points(input.File)); }
        catch (InvalidTrackException ex) { throw new RouteUnprocessableException(ex.Message); }

        if (!log.AttachTrack(input.File)) throw new TrackFileConflictException("This log can't take the file: it needs one cardio exercise without a file.");
        log.FillFromTrack((decimal)track.Stats.DistanceM / 1000m, TimeSpan.FromSeconds(Math.Round(track.Stats.ElapsedSeconds ?? 0)));
        await logs.Save(log);
        await routes.Sync(uow, log, ct);
        await uow.Do(ct);
        return new AddTrackFileOutput(input.WorkoutId, true);
    }
}
