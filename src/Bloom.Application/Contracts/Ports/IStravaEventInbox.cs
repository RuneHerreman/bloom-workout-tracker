namespace Bloom.Application.Contracts.Ports;

/// <summary>
/// A Strava webhook event as received (unverified). <paramref name="Authorized"/> carries
/// <c>updates.authorized</c> for athlete events; it is false when the athlete revoked access.
/// </summary>
public record StravaWebhookEvent(
    string ObjectType,
    long ObjectId,
    string AspectType,
    long OwnerId,
    long SubscriptionId,
    bool? Authorized
);

/// <summary>
/// Hand-off between the webhook endpoint (which must answer within 2 s) and the processing that follows.
/// The adapter collapses bursts of events for the same object into one, so an activity is fetched once.
/// </summary>
public interface IStravaEventInbox
{
    void Enqueue(StravaWebhookEvent webhookEvent);
}
