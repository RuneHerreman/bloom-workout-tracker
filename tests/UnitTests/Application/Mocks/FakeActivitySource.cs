using System.Runtime.CompilerServices;
using Bloom.Application.Contracts.Ports;

namespace UnitTests.Application.Mocks;

/// <summary>An activity source as a dictionary of activities; counts how often each one is fetched.</summary>
public sealed class FakeActivitySource(string name = "test") : IActivitySource
{
    private readonly Dictionary<string, SourceActivity> _activities = new();
    private readonly List<string> _fetches = [];

    public string Name => name;
    public bool PushesActivities { get; set; }

    /// <summary>Awaited before every track fetch: lets a test hold an import between its "already there?" check and its save.</summary>
    public Func<Task>? BeforeTrack { get; set; }

    /// <summary>The <c>since</c> of every list call, to check the sync cursor.</summary>
    public List<DateTime?> ListedSince { get; } = [];

    public IReadOnlyList<string> Fetches
    {
        get { lock (_fetches) return [.. _fetches]; }
    }

    public int FetchCount(string activityId) => Fetches.Count(id => id == activityId);

    public void Has(SourceActivity activity) => _activities[activity.Id] = activity;

    public void Lost(string activityId) => _activities.Remove(activityId);

    public Task<SourceActivity?> GetActivity(string accessToken, string activityId, CancellationToken ct = default)
    {
        lock (_fetches) _fetches.Add(activityId);
        return Task.FromResult(_activities.GetValueOrDefault(activityId));
    }

    public async IAsyncEnumerable<IReadOnlyList<SourceActivity>> Activities(string accessToken, DateTime? since, [EnumeratorCancellation] CancellationToken ct = default)
    {
        ListedSince.Add(since);
        await Task.Yield();
        yield return [.. _activities.Values.Where(a => since is null || a.StartedAt > since)];
    }

    public string BuildAuthUrl(string state) => "https://source.test/authorize";
    public Task<ActivitySourceAccount> ExchangeCode(string code, CancellationToken ct = default) =>
        Task.FromResult(new ActivitySourceAccount("42", "Athlete", new ActivitySourceTokens("access", "refresh", DateTime.UtcNow.AddHours(6))));
    public Task<ActivitySourceTokens?> TryRefreshToken(string refreshToken, CancellationToken ct = default) => Task.FromResult<ActivitySourceTokens?>(null);
    public async Task<IReadOnlyList<ActivityTrackPoint>> GetTrack(string accessToken, SourceActivity activity, CancellationToken ct = default)
    {
        if (BeforeTrack is not null) await BeforeTrack();
        return [];
    }
}
