using Bloom.Application.Contracts.Ports;
using Bloom.Infrastructure.GoogleHealth;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.GoogleHealth;

public sealed record GetGoogleHealthAuthUrlRequest(
    [FromServices] GoogleHealthApiClient Client,
    [FromServices] ICurrentUser CurrentUser,
    [FromServices] IDataProtectionProvider DataProtectionProvider
);

public sealed record GetGoogleHealthAuthUrlResponse(string Url);

public static class GetGoogleHealthAuthUrlController
{
    public const string StatePurpose = "GoogleHealth.OAuth.State";

    public static Ok<GetGoogleHealthAuthUrlResponse> Invoke([AsParameters] GetGoogleHealthAuthUrlRequest request)
    {
        var state = request.DataProtectionProvider.CreateProtector(StatePurpose).ToTimeLimitedDataProtector()
            .Protect(request.CurrentUser.UserId.Value.ToString(), lifetime: TimeSpan.FromMinutes(10));
        return TypedResults.Ok(new GetGoogleHealthAuthUrlResponse(request.Client.BuildAuthUrl(state)));
    }
}
