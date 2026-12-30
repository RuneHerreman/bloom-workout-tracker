using Bloom.Application.ActivitySources;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.ActivitySources;
using Bloom.Infrastructure.Strava;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Strava;

public sealed record GetStravaStatusRequest(
    [FromServices] IUseCase<GetActivitySourceStatusInput, GetActivitySourceStatusOutput> UseCase
);

/// <param name="InboxMode">What happens to the activities Strava reports: Inbox (they wait), Auto (rules) or Off.</param>
/// <param name="InboxMinMinutes">With Auto: shorter activities wait in the inbox.</param>
/// <param name="InboxCategories">With Auto: the kinds logged at once; empty means all.</param>
/// <param name="EverydayRules">What becomes everyday activity by itself.</param>
public sealed record GetStravaStatusResponse(bool Connected, string? AthleteName, DateTime? ConnectedAt,
    InboxMode InboxMode, int InboxMinMinutes, IReadOnlyList<string> InboxCategories, IReadOnlyList<EverydayRuleData> EverydayRules);

public static class GetStravaStatusController
{
    public static async Task<Ok<GetStravaStatusResponse>> Invoke(
        [AsParameters] GetStravaStatusRequest request,
        CancellationToken ct)
    {
        var output = await request.UseCase.Execute(new GetActivitySourceStatusInput(StravaActivitySource.SourceName), ct);
        return TypedResults.Ok(new GetStravaStatusResponse(output.Connected, output.AccountName, output.ConnectedAt,
            output.InboxMode, output.InboxMinMinutes, output.InboxCategories ?? [], output.EverydayRules ?? []));
    }
}
