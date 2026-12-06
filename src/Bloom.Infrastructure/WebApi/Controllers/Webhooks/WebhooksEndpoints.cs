using Bloom.Infrastructure.Auth;
using Bloom.Infrastructure.WebApi.Controllers.GoogleHealth;
using Bloom.Infrastructure.WebApi.Controllers.Strava;
using Bloom.Infrastructure.Webhooks;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.Routing;

namespace Bloom.Infrastructure.WebApi.Controllers.Webhooks;

public static class WebhooksEndpoints
{
    /// <summary>
    /// Third-party callbacks. This is the only part of the app meant to be reachable from the internet, so it lives
    /// beside /api rather than under it: the ingress (Tailscale Funnel or nginx) exposes /webhooks/* and nothing else.
    /// Anonymous by design (providers can't log in), therefore rate limited, and kept out of the OpenAPI document
    /// because the frontend never calls it.
    /// </summary>
    public static RouteGroupBuilder MapWebhooksEndpoints(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder webhooks = app.MapGroup(WebhookOptions.PathPrefix)
            .AllowAnonymous()
            .RequireRateLimiting(WebhookRateLimit.PolicyName)
            .ExcludeFromDescription();

        webhooks.MapGet("/health", WebhookHealthController.Invoke)
            .WithName(nameof(WebhookHealthController));

        webhooks.MapGet("/strava", StravaWebhookValidationController.Invoke)
            .WithName(nameof(StravaWebhookValidationController));

        webhooks.MapPost("/strava", StravaWebhookEventController.Invoke)
            .WithName(nameof(StravaWebhookEventController));

        webhooks.MapPost("/google-health", GoogleHealthWebhookController.Invoke)
            .WithName(nameof(GoogleHealthWebhookController));

        return webhooks;
    }
}
