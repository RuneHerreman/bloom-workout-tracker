using System.Text.Json;
using System.Text.Json.Serialization;
using Bloom.Application.Contracts.Ports;
using Bloom.Infrastructure.Strava;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;

namespace Bloom.Infrastructure.WebApi.Controllers.Strava;

/// <summary>Strava's event payload. Unsigned and untrusted: only used to know what to re-fetch.</summary>
public sealed record StravaWebhookEventBody(
    [property: JsonPropertyName("object_type")] string? ObjectType,
    [property: JsonPropertyName("object_id")] long ObjectId,
    [property: JsonPropertyName("aspect_type")] string? AspectType,
    [property: JsonPropertyName("owner_id")] long OwnerId,
    [property: JsonPropertyName("subscription_id")] long SubscriptionId,
    [property: JsonPropertyName("updates")] Dictionary<string, JsonElement>? Updates
);

public sealed record StravaWebhookEventRequest(
    [FromBody] StravaWebhookEventBody Body,
    [FromServices] IStravaEventInbox Inbox,
    [FromServices] IOptions<StravaOptions> Options
);

/// <summary>
/// Receives Strava events. It must answer within 2 seconds, so it only queues the event
/// (see <see cref="StravaEventInbox"/>); the use cases run in the background.
/// </summary>
public static class StravaWebhookEventController
{
    public static IResult Invoke([AsParameters] StravaWebhookEventRequest request)
    {
        if (!request.Options.Value.WebhooksEnabled) return TypedResults.NotFound();

        var body = request.Body;
        if (string.IsNullOrWhiteSpace(body.ObjectType) || string.IsNullOrWhiteSpace(body.AspectType))
            return TypedResults.BadRequest();

        request.Inbox.Enqueue(new StravaWebhookEvent(
            body.ObjectType,
            body.ObjectId,
            body.AspectType,
            body.OwnerId,
            body.SubscriptionId,
            AuthorizedFlag(body.Updates)));

        return TypedResults.Ok();
    }

    // Strava sends updates.authorized as the string "false" on deauthorisation.
    private static bool? AuthorizedFlag(Dictionary<string, JsonElement>? updates)
    {
        if (updates is null || !updates.TryGetValue("authorized", out var value)) return null;
        return value.ValueKind switch
        {
            JsonValueKind.True => true,
            JsonValueKind.False => false,
            JsonValueKind.String => bool.TryParse(value.GetString(), out var parsed) ? parsed : null,
            _ => null,
        };
    }
}
