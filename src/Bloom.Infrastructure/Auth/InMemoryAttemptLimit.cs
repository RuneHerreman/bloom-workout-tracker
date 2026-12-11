using Bloom.Application.Contracts.Ports;
using Bloom.Shared.Exceptions;

namespace Bloom.Infrastructure.Auth;

/// <summary>
/// <see cref="IAttemptLimit"/> in memory: tries count for <see cref="Window"/> from the first one. A restart forgets
/// them, which the limit per address (see <c>AuthRateLimit</c>) makes good enough.
/// </summary>
public sealed class InMemoryAttemptLimit(TimeProvider time) : IAttemptLimit
{
    public static readonly TimeSpan Window = TimeSpan.FromMinutes(15);
    private const int PruneAbove = 10_000;

    private readonly Lock _gate = new();
    private readonly Dictionary<string, (int Count, DateTimeOffset Until)> _tries = [];

    public void EnsureAllowed(string key, int limit)
    {
        lock (_gate)
        {
            var now = time.GetUtcNow();
            if (_tries.TryGetValue(key, out var tries) && tries.Until > now && tries.Count >= limit)
                throw new TooManyAttemptsException(tries.Until - now);
        }
    }

    public void Count(string key)
    {
        lock (_gate)
        {
            var now = time.GetUtcNow();
            if (_tries.Count > PruneAbove)
                foreach (var old in _tries.Where(t => t.Value.Until <= now).Select(t => t.Key).ToList())
                    _tries.Remove(old);

            _tries[key] = _tries.TryGetValue(key, out var tries) && tries.Until > now
                ? (tries.Count + 1, tries.Until)
                : (1, now + Window);
        }
    }

    public void Clear(string key)
    {
        lock (_gate) _tries.Remove(key);
    }
}
