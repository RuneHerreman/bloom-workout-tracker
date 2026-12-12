using System.Threading.Channels;
using Bloom.Application.Contracts.Ports;
using Microsoft.Extensions.Logging;

namespace Bloom.Infrastructure.GoogleHealth;

/// <summary>
/// In-memory <see cref="IHealthChangeInbox"/>. Notifications for the same person and data type that are
/// still waiting are merged into one covering both date ranges, so a burst of uploads is fetched once.
/// A restart loses what is queued; the daily sync catches up.
/// </summary>
public sealed class GoogleHealthNotificationInbox(ILogger<GoogleHealthNotificationInbox> logger) : IHealthChangeInbox
{
    private const int MaxPending = 10_000;

    private readonly object _gate = new();
    private readonly Dictionary<(string User, string Type, bool Deleted, string? Record), HealthChange> _pending = [];
    private readonly Channel<(string, string, bool, string?)> _ready =
        Channel.CreateUnbounded<(string, string, bool, string?)>(new UnboundedChannelOptions { SingleReader = true });

    public void Enqueue(HealthChange change)
    {
        var n = change;
        var key = (n.ExternalAccountId, n.DataType.ToLowerInvariant(), n.Deleted, n.RecordId);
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
    public async Task<HealthChange> Dequeue(CancellationToken ct)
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
