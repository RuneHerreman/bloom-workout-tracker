using Bloom.Application.Contracts.Ports;
using Bloom.Application.HealthSources;
using Bloom.Infrastructure.GoogleHealth;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;

namespace Bloom.Infrastructure.WebApi.Controllers.GoogleHealth;

public sealed record GoogleHealthCallbackRequest(
    [FromQuery] string? Code,
    [FromQuery] string? State,
    [FromQuery] string? Error,
    [FromServices] IUseCase<ConnectHealthSourceInput, ConnectHealthSourceOutput> UseCase,
    [FromServices] ICurrentUser CurrentUser,
    [FromServices] IOptions<GoogleHealthOptions> Options,
    [FromServices] IDataProtectionProvider DataProtectionProvider
);

/// <summary>Google redirects here after consent; we connect and send the person back to Connected apps with the outcome.</summary>
public static class GoogleHealthCallbackController
{
    public static async Task<Results<RedirectHttpResult, BadRequest<string>>> Invoke([AsParameters] GoogleHealthCallbackRequest request, CancellationToken ct)
    {
        var back = $"{request.Options.Value.FrontendUrl.TrimEnd('/')}/profile/apps?google-health=";
        if (!string.IsNullOrEmpty(request.Error) || string.IsNullOrEmpty(request.Code))
            return TypedResults.Redirect(back + "denied");

        try
        {
            var userId = request.DataProtectionProvider.CreateProtector(GetGoogleHealthAuthUrlController.StatePurpose)
                .ToTimeLimitedDataProtector().Unprotect(request.State ?? "");
            if (new Guid(userId) != request.CurrentUser.UserId.Value)
                return TypedResults.BadRequest("Invalid state parameter");
        }
        catch (Exception ex) when (ex is System.Security.Cryptography.CryptographicException or FormatException)
        {
            return TypedResults.BadRequest("Invalid state parameter");
        }

        var output = await request.UseCase.Execute(new ConnectHealthSourceInput(GoogleHealthApiClient.SourceName, request.Code), ct);
        return TypedResults.Redirect(back + output.Outcome switch
        {
            ConnectHealthSourceOutcome.MissingScope => "missing-scope",
            ConnectHealthSourceOutcome.ImportFailed => "import-failed",
            _ => "connected",
        });
    }
}
