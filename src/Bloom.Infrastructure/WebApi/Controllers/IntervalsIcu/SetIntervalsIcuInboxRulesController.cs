using System.ComponentModel.DataAnnotations;
using Bloom.Application.ActivitySources;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.HealthSources;
using Bloom.Domain.ActivitySources;
using Bloom.Infrastructure.IntervalsIcu;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.IntervalsIcu;

/// <param name="Mode">Inbox: every activity waits for a decision. Auto: the ones matching the rules are logged at once. Off: activities aren't fetched.</param>
/// <param name="MinMinutes">With Auto: shorter activities wait in the inbox.</param>
/// <param name="Categories">With Auto: the kinds logged at once (running, cycling, walking, swimming, strength, other); empty means all.</param>
/// <param name="EverydayRules">What becomes everyday activity by itself, in either mode; at most one per category. Left out keeps them, empty clears them.</param>
public sealed record SetIntervalsIcuInboxRulesBody(
    InboxMode Mode,
    [property: Range(0, ActivitySourceConnection.MaxInboxMinutes)] int MinMinutes,
    IReadOnlyList<string> Categories,
    IReadOnlyList<EverydayRuleData>? EverydayRules = null
);

public sealed record SetIntervalsIcuInboxRulesRequest(
    [FromBody] SetIntervalsIcuInboxRulesBody Body,
    [FromServices] IUseCase<SetSourceInboxRulesInput, SetSourceInboxRulesOutput> UseCase
);

public static class SetIntervalsIcuInboxRulesController
{
    public static async Task<NoContent> Invoke([AsParameters] SetIntervalsIcuInboxRulesRequest request, CancellationToken ct)
    {
        await request.UseCase.Execute(new SetSourceInboxRulesInput(IntervalsIcuActivitySource.SourceName, request.Body.Mode, request.Body.MinMinutes, request.Body.Categories, request.Body.EverydayRules), ct);
        return TypedResults.NoContent();
    }
}
