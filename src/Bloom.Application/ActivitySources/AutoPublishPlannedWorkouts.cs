using Bloom.Application.Contracts.Ports;
using Bloom.Domain.ActivitySources;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.ActivitySources;

/// <summary>
/// Keeps the calendars of connected apps in step with everyone's program (#354), whatever changed it: the plan, a template, a race,
/// being sick. Only people with such an app connected are looked at, and only a change sends something.
/// </summary>
public sealed class AutoPublishPlannedWorkouts(
    IUnitOfWork uow,
    IEnumerable<IPlannedWorkoutPublisher> publishers,
    PlannedWorkoutPublishing publishing,
    ILogger<AutoPublishPlannedWorkouts> logger
) : IScheduledJob
{
    public static readonly TimeSpan Interval = TimeSpan.FromMinutes(5);

    public string Name => "planned-workouts-publish";

    public DateTimeOffset? NextRunAfter(DateTimeOffset after) => after + Interval;

    public async Task Run(CancellationToken ct)
    {
        foreach (var publisher in publishers)
            foreach (var id in (await uow.Repo<IActivitySourceConnectionRepository>().BySource(publisher.Source, ct)).Select(c => c.Id).ToList())
            {
                // Each person starts clean: what failed to save for one must not be saved along with the next.
                uow.Discard();
                try
                {
                    await publishing.Run(id, publisher, DateTime.UtcNow, asked: false, ct);
                }
                catch (Exception ex) when (ex is not OperationCanceledException)
                {
                    logger.LogError(ex, "Publishing planned workouts to {Source} failed for connection {ConnectionId}", publisher.Source, id.Value);
                }
            }
    }
}
