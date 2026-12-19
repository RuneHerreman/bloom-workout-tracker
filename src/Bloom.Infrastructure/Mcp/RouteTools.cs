using System.ComponentModel;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Routes;
using ModelContextProtocol;
using ModelContextProtocol.Server;

namespace Bloom.Infrastructure.Mcp;

/// <param name="When">When the activity that holds the record started.</param>
/// <param name="Improved">How many times the record has been broken since the first effort (the baseline).</param>
public sealed record McpBestEffort(
    string Key, string Label, string Kind, string Sport, double DistanceM, double DurationS, double AvgSpeedMps, int? AvgPowerW,
    DateTime When, Guid WorkoutId, int Activities, int Improved);

public sealed record McpBestEfforts(IReadOnlyList<McpBestEffort> Records);

/// <summary>Best efforts, route records and splits per km for running and riding (#293). Cardio &amp; routes module; no tracks, no polylines.</summary>
[McpServerToolType]
public sealed class RouteTools
{
    [McpServerTool(Name = "get_best_efforts", ReadOnly = true), Description(
        "The user's personal records over every recorded run and ride: best 400 m to marathon, best 5, 20 and 60 minutes, with the time, when it was set, " +
        "which workout holds it and how often it has been improved. Shortest distance first.")]
    public static async Task<McpBestEfforts> BestEfforts(
        IUseCase<GetBestEffortsInput, GetBestEffortsOutput> efforts,
        [Description("Only Running or Cycling.")] string? sport = null,
        CancellationToken ct = default)
    {
        var records = (await efforts.Execute(new GetBestEffortsInput(), ct)).Records
            .Where(r => sport is null || string.Equals(r.Sport, sport, StringComparison.OrdinalIgnoreCase))
            .Select(r => new McpBestEffort(
                r.Key, r.Label, r.Kind, r.Sport, r.Best.Effort.DistanceM, r.Best.Effort.DurationS, r.Best.Effort.AvgSpeedMps, r.Best.Effort.AvgPowerW,
                r.Best.StartedAt, r.Best.WorkoutId, r.Activities, r.Progression.Count - 1))
            .ToList();
        return new McpBestEfforts(records);
    }

    [McpServerTool(Name = "get_activity_best_efforts", ReadOnly = true), Description(
        "The fastest stretches inside one recorded run or ride (its best 1 km, 5 km, ...), each marked when it was a personal record (isPr) " +
        "or still is the best (isRecord). Use it to say how today's run compares with the records.")]
    public static Task<GetRouteBestEffortsOutput> ActivityBestEfforts(
        IUseCase<GetRouteBestEffortsInput, GetRouteBestEffortsOutput> efforts,
        [Description("The workout's id, from list_workouts.")] Guid id,
        [Description("Which exercise's track when the workout has several (its order); the first when left out.")] int? exercise = null,
        CancellationToken ct = default) =>
        efforts.Execute(new GetRouteBestEffortsInput(id, exercise), ct);

    [McpServerTool(Name = "get_splits", ReadOnly = true), Description(
        "The splits per kilometre of a recorded run or ride: time, pace (seconds per km), average heart rate and elevation change of each km; " +
        "the last one may be a partial kilometre. Empty without a clock in the file.")]
    public static async Task<GetRouteSplitsOutput> Splits(
        IUseCase<GetRouteSplitsInput, GetRouteSplitsOutput> splits,
        [Description("The workout's id, from list_workouts.")] Guid id,
        [Description("Which exercise's track when the workout has several (its order); the first when left out.")] int? exercise = null,
        CancellationToken ct = default)
    {
        try
        {
            return await splits.Execute(new GetRouteSplitsInput(id, exercise), ct);
        }
        catch (Bloom.Shared.Exceptions.RouteNotFoundException)
        {
            throw new McpException("That workout has no recorded track (or isn't yours).");
        }
    }
}
