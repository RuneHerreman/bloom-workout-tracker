using System.Threading.Channels;
using Bloom.Application.Contracts.Ports;
using Microsoft.Extensions.Logging;

namespace Bloom.Infrastructure.GoogleHealth;

/// <summary>
/// In-memory <see cref="IGoogleHealthNotificationInbox"/>. Notifications for the same person and data type that are
/// still waiting are merged into one covering both date ranges, so a burst of uploads is fetched once.
/// A restart loses what is queued; the daily sync catches up.
/// </summary>
public sealed class GoogleHealthNotificationInbox(ILogger<GoogleHealthNotificationInbox> logger) : IGoogleHealthNotificationInbox
{
    private const int MaxPending = 10_000;

    private readonly object _gate = new();
    private readonly Dictionary<(string User, string Type, string Op, string? Record), GoogleHealthNotification> _pending = [];
    private readonly Channel<(string, string, string, string?)> _ready =
        Channel.CreateUnbounded<(string, string, string, string?)>(new UnboundedChannelOptions { SingleReader = true });

    public void Enqueue(GoogleHealthNotification notification)
    {
        var n = notification;
        var key = (n.HealthUserId, n.DataType.ToLowerInvariant(), n.Operation.ToUpperInvariant(), n.RecordId);
        lock (_gate)
        {
            if (_pending.TryGetValue(key, out var waiting))
            {
                _pending[key] = waiting with
                {
                    From = n.From < waiting.From ? n.From : waiting.From,
                    To = n.To > waiting.To ? n.To : waiting.To,
                };
                return;
            }
            if (_pending.Count >= MaxPending)
            {
                logger.LogWarning("Google Health notification queue is full; dropping a {DataType} notification", n.DataType);
                return;
            }
            _pending[key] = n;
            _ready.Writer.TryWrite(key);
        }
    }

    /// <summary>Waits for the next notification. One consumer only.</summary>
    public async Task<GoogleHealthNotification> Dequeue(CancellationToken ct)
    {
        var key = await _ready.Reader.ReadAsync(ct);
        lock (_gate)
        {
            var n = _pending[key];
            _pending.Remove(key);
            return n;
        }
    }
}
