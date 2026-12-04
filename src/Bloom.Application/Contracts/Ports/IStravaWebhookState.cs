namespace Bloom.Application.Contracts.Ports;

/// <summary>What this instance knows about its Strava push subscription.</summary>
public interface IStravaWebhookState
{
    /// <summary>The id of our subscription at Strava; null while webhooks are disabled or not (yet) registered.</summary>
    long? SubscriptionId { get; }
}
