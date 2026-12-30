using System.ComponentModel;
using Bloom.Application.ActivitySources;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.HealthSources;
using Bloom.Infrastructure.GoogleHealth;
using Bloom.Infrastructure.IntervalsIcu;
using Bloom.Infrastructure.Strava;
using ModelContextProtocol;
using ModelContextProtocol.Server;

namespace Bloom.Infrastructure.Mcp;

/// <summary>The connected apps: whether each is connected and bringing them up to date, like Sync now in the profile.</summary>
[McpServerToolType]
public sealed class SourceTools
{
    public sealed record McpSources(GetActivitySourceStatusOutput Strava, GetHealthSourceStatusOutput GoogleHealth, GetActivitySourceStatusOutput IntervalsIcu);

    /// <param name="Reconnect">Apps that refused access: they need connecting again in Bloom's profile.</param>
    public sealed record McpSync(int Activities, HealthImportResult? HealthRecords, IReadOnlyList<SourceToReconnect> Reconnect, string Message);

    /// <summary>The source's name as Bloom stores it, from what an assistant may write.</summary>
    internal static string Source(string source) => source.Trim().ToLowerInvariant() switch
    {
        StravaActivitySource.SourceName => StravaActivitySource.SourceName,
        GoogleHealthApiClient.SourceName or "google" or "google health" or "google_health" => GoogleHealthApiClient.SourceName,
        IntervalsIcuActivitySource.SourceName or "intervals" or "intervals.icu" or "intervals_icu" => IntervalsIcuActivitySource.SourceName,
        _ => throw new McpException("The source is strava, google-health or intervals-icu."),
    };

    [McpServerTool(Name = "get_sources", ReadOnly = true), Description(
        "The connected apps: Strava and intervals.icu (account, since when, inbox rules) and Google Health (since when, last sync, whether new data " +
        "arrives within a minute, inbox rules, workouts waiting in the inbox). Connecting one is done in Bloom's profile.")]
    public static async Task<McpSources> Sources(
        IUseCase<GetActivitySourceStatusInput, GetActivitySourceStatusOutput> activity,
        IUseCase<GetHealthSourceStatusInput, GetHealthSourceStatusOutput> health,
        CancellationToken ct) =>
        new(await activity.Execute(new GetActivitySourceStatusInput(StravaActivitySource.SourceName), ct),
            await health.Execute(new GetHealthSourceStatusInput(GoogleHealthApiClient.SourceName), ct),
            await activity.Execute(new GetActivitySourceStatusInput(IntervalsIcuActivitySource.SourceName), ct));

    [McpServerTool(Name = "sync_sources", Idempotent = true), Description(
        "Bring connected apps up to date. Name one to sync it now, like Sync now in the profile; left out syncs every connected app " +
        "that is due, as opening Bloom does (Strava waits 5 minutes between syncs, longer while it pushes activities itself).")]
    public static async Task<McpSync> Sync(
        IUseCase<SyncConnectedSourcesInput, SyncConnectedSourcesOutput> all,
        IUseCase<SyncActivitiesInput, SyncActivitiesOutput> activities,
        IUseCase<SyncHealthSourceInput, SyncHealthSourceOutput> health,
        [Description("strava, google-health or intervals-icu; left out syncs every connected app that is due.")] string? source = null,
        CancellationToken ct = default)
    {
        if (source is null)
        {
            var r = await all.Execute(new SyncConnectedSourcesInput(), ct);
            return new McpSync(r.Activities, null, r.Reconnect, $"{r.Activities} activities and {r.HealthRecords} health records brought in.");
        }
        if (Source(source) == StravaActivitySource.SourceName)
        {
            var r = await activities.Execute(new SyncActivitiesInput(StravaActivitySource.SourceName), ct);
            return new McpSync(r.Imported, null, [], r.Imported == 0
                ? "Nothing new from Strava (or it synced less than 5 minutes ago, or isn't connected)."
                : $"{r.Imported} new activities from Strava.");
        }
        if (Source(source) == IntervalsIcuActivitySource.SourceName)
        {
            var r = await activities.Execute(new SyncActivitiesInput(IntervalsIcuActivitySource.SourceName, Now: true), ct);
            return new McpSync(r.Imported, null, [], r.Imported == 0
                ? "Nothing new from intervals.icu (or it isn't connected)."
                : $"{r.Imported} new activities from intervals.icu.");
        }
        var h = (await health.Execute(new SyncHealthSourceInput(GoogleHealthApiClient.SourceName), ct)).Imported;
        return new McpSync(h.Exercise, h, [], "Google Health is up to date.");
    }
}
