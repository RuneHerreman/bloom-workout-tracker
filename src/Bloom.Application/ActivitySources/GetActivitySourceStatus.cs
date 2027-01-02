using Bloom.Application.Contracts.Ports;
using Bloom.Domain.ActivitySources;

namespace Bloom.Application.ActivitySources;

public sealed record GetActivitySourceStatusInput(string Source);
/// <param name="EverydayRules">What becomes everyday activity by itself.</param>
/// <param name="PublishProblem">Why planned workouts don't reach its calendar; null when nothing is wrong.</param>
/// <param name="InboxMode">What happens to the activities it reports: Inbox, Auto (rules) or Off.</param>
public sealed record GetActivitySourceStatusOutput(bool Connected, string? AccountName, DateTime? ConnectedAt,
    InboxMode InboxMode = InboxMode.Inbox, int InboxMinMinutes = 20, IReadOnlyList<string>? InboxCategories = null, IReadOnlyList<EverydayRuleData>? EverydayRules = null,
    PublishProblem? PublishProblem = null);

public class GetActivitySourceStatus(IUnitOfWork uow, ICurrentUser currentUser)
    : IUseCase<GetActivitySourceStatusInput, GetActivitySourceStatusOutput>
{
    public async Task<GetActivitySourceStatusOutput> Execute(GetActivitySourceStatusInput input, CancellationToken ct = default)
    {
        var connection = await uow.Repo<IActivitySourceConnectionRepository>().ByUserId(currentUser.UserId, input.Source, ct);
        return connection.HasValue
            ? new GetActivitySourceStatusOutput(true, connection.Value.AccountName, connection.Value.ConnectedAt,
                connection.Value.InboxMode, connection.Value.InboxMinMinutes, connection.Value.InboxCategoryList, EverydayRuleData.Of(connection.Value), connection.Value.PublishProblem)
            : new GetActivitySourceStatusOutput(false, null, null);
    }
}
