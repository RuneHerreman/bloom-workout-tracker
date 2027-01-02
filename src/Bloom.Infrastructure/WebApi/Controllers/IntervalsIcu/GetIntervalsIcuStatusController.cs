using Bloom.Application.ActivitySources;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.ActivitySources;
using Bloom.Infrastructure.IntervalsIcu;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;

namespace Bloom.Infrastructure.WebApi.Controllers.IntervalsIcu;

public sealed record GetIntervalsIcuStatusRequest(
    [FromServices] IUseCase<GetActivitySourceStatusInput, GetActivitySourceStatusOutput> UseCase,
    [FromServices] IOptions<IntervalsIcuOptions> Options
);

/// <param name="SignInAvailable">This Bloom instance has an intervals.icu app, so people can connect by signing in there.</param>
/// <param name="ApiKeyAvailable">People can connect with their own intervals.icu API key.</param>
/// <param name="InboxMode">What happens to the activities intervals.icu reports: Inbox (they wait), Auto (rules) or Off.</param>
/// <param name="InboxMinMinutes">With Auto: shorter activities wait in the inbox.</param>
/// <param name="InboxCategories">With Auto: the kinds logged at once; empty means all.</param>
/// <param name="EverydayRules">What becomes everyday activity by itself.</param>
/// <param name="PublishProblem">Why planned rides don't reach the calendar there: AccessRefused (connect again) or Failed (tried again within the hour); null when nothing is wrong.</param>
public sealed record GetIntervalsIcuStatusResponse(bool SignInAvailable, bool ApiKeyAvailable, bool Connected, string? AthleteName, DateTime? ConnectedAt,
    InboxMode InboxMode, int InboxMinMinutes, IReadOnlyList<string> InboxCategories, IReadOnlyList<EverydayRuleData> EverydayRules,
    PublishProblem? PublishProblem);

public static class GetIntervalsIcuStatusController
{
    public static async Task<Ok<GetIntervalsIcuStatusResponse>> Invoke(
        [AsParameters] GetIntervalsIcuStatusRequest request,
        CancellationToken ct)
    {
        var output = await request.UseCase.Execute(new GetActivitySourceStatusInput(IntervalsIcuActivitySource.SourceName), ct);
        return TypedResults.Ok(new GetIntervalsIcuStatusResponse(request.Options.Value.IsConfigured, request.Options.Value.ApiKeysEnabled, output.Connected, output.AccountName, output.ConnectedAt,
            output.InboxMode, output.InboxMinMinutes, output.InboxCategories ?? [], output.EverydayRules ?? [], output.PublishProblem));
    }
}
