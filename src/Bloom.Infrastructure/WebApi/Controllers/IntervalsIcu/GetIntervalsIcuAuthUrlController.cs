using Bloom.Application.ActivitySources;
using Bloom.Application.Contracts.Ports;
using Bloom.Infrastructure.IntervalsIcu;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.IntervalsIcu;

public sealed record GetIntervalsIcuAuthUrlRequest(
    [FromServices] IEnumerable<IActivitySource> Sources,
    [FromServices] ICurrentUser CurrentUser,
    [FromServices] IDataProtectionProvider DataProtectionProvider
);

public sealed record GetIntervalsIcuAuthUrlResponse(string Url);

public static class GetIntervalsIcuAuthUrlController
{
    public const string StatePurpose = "IntervalsIcu.OAuth.State";

    public static Ok<GetIntervalsIcuAuthUrlResponse> Invoke([AsParameters] GetIntervalsIcuAuthUrlRequest request)
    {
        var protector = request.DataProtectionProvider
            .CreateProtector(StatePurpose)
            .ToTimeLimitedDataProtector();

        var state = protector.Protect(
            request.CurrentUser.UserId.Value.ToString(),
            lifetime: TimeSpan.FromMinutes(10));

        var url = request.Sources.Named(IntervalsIcuActivitySource.SourceName).BuildAuthUrl(state);
        return TypedResults.Ok(new GetIntervalsIcuAuthUrlResponse(url));
    }
}
