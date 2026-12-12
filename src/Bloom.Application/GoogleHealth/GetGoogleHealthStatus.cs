using Bloom.Application.Contracts.Ports;
using Bloom.Domain.ActivitySources;
using Bloom.Domain.GoogleHealth;

namespace Bloom.Application.GoogleHealth;

public sealed record GetGoogleHealthStatusInput;

/// <param name="Webhooks">New data arrives within a minute (a webhook subscription exists); otherwise once a day.</param>
/// <param name="ExerciseMode">What happens to workouts Google reports: Inbox, Auto (rules) or Off.</param>
/// <param name="ExerciseCategories">With Auto: the kinds logged at once; empty means all.</param>
/// <param name="PendingActivities">Workouts waiting in the inbox for a decision.</param>
public sealed record GetGoogleHealthStatusOutput(
    bool Connected, DateTime? ConnectedAt, DateTime? LastSyncedAt, bool Webhooks,
    GoogleExerciseMode ExerciseMode = GoogleExerciseMode.Inbox, int ExerciseMinMinutes = 20,
    IReadOnlyList<string>? ExerciseCategories = null, int PendingActivities = 0);

public class GetGoogleHealthStatus(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<GetGoogleHealthStatusInput, GetGoogleHealthStatusOutput>
{
    public async Task<GetGoogleHealthStatusOutput> Execute(GetGoogleHealthStatusInput input, CancellationToken ct = default)
    {
        var conn = await uow.Repo<IGoogleHealthConnectionRepository>().ByUserId(currentUser.UserId, ct);
        if (!conn.HasValue) return new GetGoogleHealthStatusOutput(false, null, null, false);
        var c = conn.Value;
        return new GetGoogleHealthStatusOutput(true, c.ConnectedAt, c.LastSyncedAt, c.SubscriptionId is not null,
            c.ExerciseMode, c.ExerciseMinMinutes, c.ExerciseCategoryList, await uow.Repo<IInboxActivityRepository>().CountPending(currentUser.UserId, ct));
    }
}
