using System.Runtime.CompilerServices;
using Bloom.Application.Contracts.Ports;
using Bloom.Shared.Exceptions;

namespace UnitTests.Application.Mocks;

/// <summary>An activity source as a dictionary of activities; counts how often each one is fetched.</summary>
public sealed class FakeActivitySource(string name = "test") : IActivitySource
{
    private readonly Dictionary<string, SourceActivity> _activities = new();
    private readonly List<string> _fetches = [];

    public string Name => name;
    public bool PushesActivities { get; set; }
    public bool RecordsTracks { get; set; }
    /// <summary>The person unticked access to activities on the consent screen.</summary>
    public bool MissingPermissions { get; set; }
    public string RefreshToken { get; set; } = "refresh";

    /// <summary>The person took Bloom's access away at the source.</summary>
    public bool Revoked { get; set; }
    /// <summary>The account the person signs in with there.</summary>
    public SourceAccount Account { get; set; } = new("42", "Athlete", new SourceTokens("access", "refresh", DateTime.UtcNow.AddHours(6)));

    /// <summary>The track each activity has, by id; none when absent.</summary>
    public Dictionary<string, IReadOnlyList<ActivityTrackPoint>> Tracks { get; } = [];
    /// <summary>Makes every track request fail, like a rate limit or an outage.</summary>
    public bool TracksFail { get; set; }

    /// <summary>The GPS track every activity has.</summary>
    public IReadOnlyList<ActivityTrackPoint> Track { get; set; } = [];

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
        if (Revoked) throw new ActivitySourceAccessRevokedException("no longer accepted");
        await Task.Yield();
        yield return [.. _activities.Values.Where(a => since is null || a.StartedAt > since - TimeSpan.FromDays(3))];
    }

    public string? CategoryOf(string exercise) => exercise switch { "Road Cycling" => "cycling", "Outdoor Run" => "running", _ => null };

    public string BuildAuthUrl(string state) => "https://source.test/authorize";
    public Task<SourceAccount> ExchangeCode(string code, CancellationToken ct = default) =>
        Task.FromResult(Account with { Tokens = Account.Tokens with { RefreshToken = RefreshToken }, MissingPermissions = MissingPermissions });
    /// <summary>The one API key it accepts.</summary>
    public const string ApiKey = "good-key";
    public Task<SourceAccount?> AccountForKey(string apiKey, CancellationToken ct = default) =>
        Task.FromResult(apiKey == ApiKey ? new SourceAccount("42", "Athlete", new SourceTokens(apiKey, "", DateTime.UtcNow.AddYears(100))) : null);
    public string DisplayName => Name;

    public Task<SourceTokens?> TryRefreshToken(string refreshToken, CancellationToken ct = default) => Task.FromResult<SourceTokens?>(null);
    public async Task<IReadOnlyList<ActivityTrackPoint>> GetTrack(string accessToken, SourceActivity activity, CancellationToken ct = default)
    {
        if (BeforeTrack is not null) await BeforeTrack();
        if (TracksFail) throw new HttpRequestException("no streams right now");
        return Tracks.GetValueOrDefault(activity.Id, Track);
    }
}
