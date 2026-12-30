using Bloom.Application.ActivitySources;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.ActivitySources;

namespace Bloom.Application.HealthSources;

public sealed record GetHealthSourceStatusInput(string Source);

/// <param name="Webhooks">New data arrives within a minute (a webhook subscription exists); otherwise once a day.</param>
/// <param name="InboxMode">What happens to workouts the source reports: Inbox, Auto (rules) or Off.</param>
/// <param name="InboxCategories">With Auto: the kinds logged at once; empty means all.</param>
/// <param name="EverydayRules">What becomes everyday activity by itself.</param>
/// <param name="PendingActivities">Workouts waiting in the inbox for a decision.</param>
public sealed record GetHealthSourceStatusOutput(
    bool Connected, DateTime? ConnectedAt, DateTime? LastSyncedAt, bool Webhooks,
    InboxMode InboxMode = InboxMode.Inbox, int InboxMinMinutes = 20,
    IReadOnlyList<string>? InboxCategories = null, int PendingActivities = 0, IReadOnlyList<EverydayRuleData>? EverydayRules = null);

public class GetHealthSourceStatus(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<GetHealthSourceStatusInput, GetHealthSourceStatusOutput>
{
    public async Task<GetHealthSourceStatusOutput> Execute(GetHealthSourceStatusInput input, CancellationToken ct = default)
    {
        var conn = await uow.Repo<IActivitySourceConnectionRepository>().ByUserId(currentUser.UserId, input.Source, ct);
        if (!conn.HasValue) return new GetHealthSourceStatusOutput(false, null, null, false);
        var c = conn.Value;
        return new GetHealthSourceStatusOutput(true, c.ConnectedAt, c.HealthSyncedAt ?? c.LastSyncedAt, c.SubscriptionId is not null,
            c.InboxMode, c.InboxMinMinutes, c.InboxCategoryList, await uow.Repo<IInboxActivityRepository>().CountPending(currentUser.UserId, ct), EverydayRuleData.Of(c));
    }
}
