using System.Threading.Channels;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Bloom.Infrastructure.Strava;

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
/// Hand-off between the webhook endpoint (which must answer within 2 s) and <see cref="StravaEventProcessor"/>, in memory
/// on System.Threading.Channels. Events for the same Strava object
/// are held for a short window and collapsed into one (the last aspect wins, but a delete sticks), because one
/// save in Strava can produce several events and each would otherwise trigger an API fetch.
/// A restart loses queued events; the scheduled auto-sync is the safety net for that.
/// </summary>
public sealed class StravaEventInbox
{
    private const int MaxPending = 10_000;
    private const string DeleteAspect = "delete";

    private readonly TimeSpan _window;
    private readonly ILogger<StravaEventInbox> _logger;
    private readonly TimeProvider _time;
    private readonly object _gate = new();
    private readonly Dictionary<(string Type, long Id), Pending> _pending = [];
    private readonly Channel<(string Type, long Id)> _ready = Channel.CreateUnbounded<(string, long)>(
        new UnboundedChannelOptions { SingleReader = true });

    public StravaEventInbox(IOptions<StravaOptions> options, ILogger<StravaEventInbox> logger)
        : this(TimeSpan.FromSeconds(Math.Max(0, options.Value.WebhookCoalesceSeconds)), logger, TimeProvider.System)
    {
    }

    public StravaEventInbox(TimeSpan window, ILogger<StravaEventInbox> logger, TimeProvider time)
    {
        _window = window;
        _logger = logger;
        _time = time;
    }

    public void Enqueue(StravaWebhookEvent webhookEvent)
    {
        var key = (webhookEvent.ObjectType.ToLowerInvariant(), webhookEvent.ObjectId);
        lock (_gate)
        {
            if (_pending.TryGetValue(key, out var pending))
            {
                // A delete is final; anything else is superseded by the newest event.
                if (!string.Equals(pending.Event.AspectType, DeleteAspect, StringComparison.OrdinalIgnoreCase))
                    pending.Event = webhookEvent;
                return;
            }

            if (_pending.Count >= MaxPending)
            {
                _logger.LogWarning("Strava event queue is full; dropping event for {ObjectType} {ObjectId}", webhookEvent.ObjectType, webhookEvent.ObjectId);
                return;
            }

            _pending[key] = new Pending(webhookEvent, _time.GetUtcNow() + _window);
            _ready.Writer.TryWrite(key);
        }
    }

    /// <summary>Waits for the next event whose collapse window has passed. One consumer only.</summary>
    public async Task<StravaWebhookEvent> Dequeue(CancellationToken ct)
    {
        var key = await _ready.Reader.ReadAsync(ct);

        DateTimeOffset dueAt;
        lock (_gate) dueAt = _pending[key].DueAt;

        var wait = dueAt - _time.GetUtcNow();
        if (wait > TimeSpan.Zero)
            await Task.Delay(wait, _time, ct);

        lock (_gate)
        {
            var pending = _pending[key];
            _pending.Remove(key);
            return pending.Event;
        }
    }

    private sealed class Pending(StravaWebhookEvent webhookEvent, DateTimeOffset dueAt)
    {
        public StravaWebhookEvent Event { get; set; } = webhookEvent;
        public DateTimeOffset DueAt { get; } = dueAt;
    }
}
