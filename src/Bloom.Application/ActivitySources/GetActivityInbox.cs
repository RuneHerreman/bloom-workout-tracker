using Bloom.Application.Contracts.Ports;
using Bloom.Domain.ActivitySources;

namespace Bloom.Application.ActivitySources;

public sealed record GetActivityInboxInput;

public sealed record InboxOverlapData(Guid WorkoutId, string Name, DateTime LoggedAt);

/// <param name="Overlaps">Workouts logged around the same time: it may be the one already logged.</param>
public sealed record InboxActivityData(
    Guid Id,
    string Source,
    string Name,
    string Exercise,
    string Category,
    DateTime StartedAt,
    int DurationMinutes,
    double DistanceKm,
    int? AvgHeartRate,
    int? Kcal,
    IReadOnlyList<InboxOverlapData> Overlaps,
    /// <summary>It comes with a GPS route (logged with it).</summary>
    bool HasRoute = false
);

public sealed record GetActivityInboxOutput(IReadOnlyList<InboxActivityData> Items);

/// <summary>The activities waiting for the signed-in person to decide, newest first.</summary>
public class GetActivityInbox(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<GetActivityInboxInput, GetActivityInboxOutput>
{
    public async Task<GetActivityInboxOutput> Execute(GetActivityInboxInput input, CancellationToken ct = default)
    {
        var items = new List<InboxActivityData>();
        foreach (var a in await uow.Repo<IInboxActivityRepository>().Pending(currentUser.UserId, ct))
        {
            var overlaps = (await ActivityInbox.Overlapping(uow, a, ct)).Select(w => new InboxOverlapData(w.Id, w.Name, w.LoggedAt)).ToList();
            items.Add(new InboxActivityData(a.Id.Value, a.Source, a.Name, a.Exercise, a.Category, a.StartedAt, a.DurationMinutes,
                Math.Round(a.DistanceMeters / 1000d, 2), a.AvgHeartRate, a.Kcal, overlaps, a.HasTrack));
        }
        return new GetActivityInboxOutput(items);
    }
}
