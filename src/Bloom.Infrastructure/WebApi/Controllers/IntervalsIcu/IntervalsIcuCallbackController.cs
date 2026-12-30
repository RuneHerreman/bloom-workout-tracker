using Bloom.Application.ActivitySources;
using Bloom.Application.Contracts.Ports;
using Bloom.Infrastructure.IntervalsIcu;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;

namespace Bloom.Infrastructure.WebApi.Controllers.IntervalsIcu;

public sealed record IntervalsIcuCallbackRequest(
    [FromQuery] string? Code,
    [FromQuery] string? State,
    [FromQuery] string? Error,
    [FromServices] IUseCase<ConnectActivitySourceInput, ConnectActivitySourceOutput> UseCase,
    [FromServices] ICurrentUser CurrentUser,
    [FromServices] IOptions<IntervalsIcuOptions> Options,
    [FromServices] IDataProtectionProvider DataProtectionProvider
);

/// <summary>intervals.icu redirects here after consent; we connect and send the person back to Connected apps with the outcome.</summary>
public static class IntervalsIcuCallbackController
{
    public static async Task<Results<RedirectHttpResult, BadRequest<string>>> Invoke([AsParameters] IntervalsIcuCallbackRequest request, CancellationToken ct)
    {
        var back = $"{request.Options.Value.FrontendUrl.TrimEnd('/')}/profile/apps?intervals-icu=";
        if (!string.IsNullOrEmpty(request.Error) || string.IsNullOrEmpty(request.Code))
            return TypedResults.Redirect(back + "denied");

        try
        {
            var userId = request.DataProtectionProvider.CreateProtector(GetIntervalsIcuAuthUrlController.StatePurpose)
                .ToTimeLimitedDataProtector().Unprotect(request.State ?? "");
            if (new Guid(userId) != request.CurrentUser.UserId.Value)
                return TypedResults.BadRequest("Invalid state parameter");
        }
        catch (Exception ex) when (ex is System.Security.Cryptography.CryptographicException or FormatException)
        {
            return TypedResults.BadRequest("Invalid state parameter");
        }

        var output = await request.UseCase.Execute(new ConnectActivitySourceInput(IntervalsIcuActivitySource.SourceName, request.Code), ct);
        return TypedResults.Redirect(back + (output.MissingPermissions ? "missing-scope" : "connected"));
    }
}
