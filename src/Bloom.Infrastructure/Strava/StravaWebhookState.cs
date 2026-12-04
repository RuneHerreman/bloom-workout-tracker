using Bloom.Application.Contracts.Ports;

namespace Bloom.Infrastructure.Strava;

/// <summary>
/// Holds the id of our Strava push subscription. It is not persisted: Strava lists the subscription on every
/// startup (<see cref="StravaWebhookRegistrationService"/>), so the id is always rediscovered from the source of truth.
/// </summary>
public sealed class StravaWebhookState : IStravaWebhookState
{
    private long _subscriptionId;

    public long? SubscriptionId
    {
        get
        {
            var id = Interlocked.Read(ref _subscriptionId);
            return id == 0 ? null : id;
        }
    }

    public void Set(long subscriptionId) => Interlocked.Exchange(ref _subscriptionId, subscriptionId);
}
