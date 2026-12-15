using Bloom.Application.Contracts.Ports;
using Bloom.Domain.ActivitySources;
using Bloom.Domain.LoggedWorkouts;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.ActivitySources;

/// <summary>
/// Fetches the routes of inbox activities that were logged or linked without theirs: the source couldn't be reached, or
/// it happened before accepting brought the route along. Each is done once; a source that is switched off or not connected
/// isn't asked. Bounded by <see cref="MaxPerRun"/>, so a long list doesn't eat a source's rate limit.
/// </summary>
public sealed class AttachInboxTracks(IUnitOfWork uow, InboxTracks tracks, ILogger<AttachInboxTracks> logger) : IScheduledJob
{
    public static readonly TimeSpan Interval = TimeSpan.FromMinutes(30);
    public const int MaxPerRun = 20;

    public string Name => "inbox-tracks";

    public DateTimeOffset? NextRunAfter(DateTimeOffset after) => after + Interval;

    public async Task Run(CancellationToken ct)
    {
        var attached = await Process(ct);
        if (attached > 0) logger.LogInformation("Attached the route of {Count} inbox activities", attached);
    }

    /// <summary>Returns how many workouts got their route.</summary>
    public async Task<int> Process(CancellationToken ct)
    {
        var workouts = uow.Repo<ILoggedWorkoutRepository>();
        var inbox = uow.Repo<IInboxActivityRepository>();
        var attached = 0;
        foreach (var conn in await uow.Repo<IActivitySourceConnectionRepository>().All(ct))
        {
            foreach (var item in await inbox.OwedTracks(conn.UserId, conn.Source, MaxPerRun, ct))
            {
                var workout = await workouts.ById(new LoggedWorkoutId(item.LoggedWorkoutId!.Value));
                if (workout.HasValue)
                {
                    if (await tracks.Attach(uow, item, workout.Value, ct)) attached++;
                }
                else
                {
                    // The workout was deleted since.
                    item.SettleTrack();
                    await inbox.Save(item);
                }
                await uow.Do(ct);
                // The source isn't answering: the rest can wait for the next run too.
                if (item.TrackPending) break;
            }
        }
        return attached;
    }
}
