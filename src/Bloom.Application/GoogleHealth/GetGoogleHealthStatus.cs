using Bloom.Application.Contracts.Ports;
using Bloom.Domain.ActivitySources;

namespace Bloom.Application.GoogleHealth;

public sealed record GetGoogleHealthStatusInput;

/// <param name="Webhooks">New data arrives within a minute (a webhook subscription exists); otherwise once a day.</param>
/// <param name="ExerciseMode">What happens to workouts Google reports: Inbox, Auto (rules) or Off.</param>
/// <param name="ExerciseCategories">With Auto: the kinds logged at once; empty means all.</param>
/// <param name="PendingActivities">Workouts waiting in the inbox for a decision.</param>
public sealed record GetGoogleHealthStatusOutput(
    bool Connected, DateTime? ConnectedAt, DateTime? LastSyncedAt, bool Webhooks,
    InboxMode ExerciseMode = InboxMode.Inbox, int ExerciseMinMinutes = 20,
    IReadOnlyList<string>? ExerciseCategories = null, int PendingActivities = 0);

public class GetGoogleHealthStatus(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<GetGoogleHealthStatusInput, GetGoogleHealthStatusOutput>
{
    public async Task<GetGoogleHealthStatusOutput> Execute(GetGoogleHealthStatusInput input, CancellationToken ct = default)
    {
        var conn = await uow.Repo<IActivitySourceConnectionRepository>().ByUserId(currentUser.UserId, GoogleHealthSource.Name, ct);
        if (!conn.HasValue) return new GetGoogleHealthStatusOutput(false, null, null, false);
        var c = conn.Value;
        return new GetGoogleHealthStatusOutput(true, c.ConnectedAt, c.HealthSyncedAt ?? c.LastSyncedAt, c.SubscriptionId is not null,
            c.InboxMode, c.InboxMinMinutes, c.InboxCategoryList, await uow.Repo<IInboxActivityRepository>().CountPending(currentUser.UserId, ct));
    }
}
