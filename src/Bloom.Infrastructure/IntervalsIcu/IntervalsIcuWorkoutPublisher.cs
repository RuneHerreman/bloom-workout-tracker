using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using System.Text;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Shared.Exceptions;

namespace Bloom.Infrastructure.IntervalsIcu;

/// <summary>
/// Planned rides on the intervals.icu calendar (#354), where OnelapFit gets them for a Magene. Only rides, and always as "Ride":
/// OnelapFit doesn't show another type. The steps are written in intervals.icu's workout text, which it reads into steps itself.
/// </summary>
public sealed class IntervalsIcuWorkoutPublisher(HttpClient http) : IPlannedWorkoutPublisher
{
    private const string EventsUrl = "https://intervals.icu/api/v1/athlete/0/events";

    public string Source => IntervalsIcuActivitySource.SourceName;
    public IReadOnlySet<CardioDiscipline> Disciplines { get; } = new HashSet<CardioDiscipline> { CardioDiscipline.Ride };

    public async Task<string> Publish(string accessToken, PlannedWorkout workout, string? id, CancellationToken ct = default)
    {
        var body = new IntervalsIcuEvent("WORKOUT", "Ride", string.Create(CultureInfo.InvariantCulture, $"{workout.Date:yyyy-MM-dd}T00:00:00"), workout.Name, Text(workout.Steps), workout.Key);
        if (id is not null)
        {
            using var updated = await Send(HttpMethod.Put, $"{EventsUrl}/{Uri.EscapeDataString(id)}", accessToken, body, ct);
            // Deleted there by hand: it's made again below.
            if (updated.StatusCode != HttpStatusCode.NotFound) return await Id(updated, ct);
        }
        // By uid, so one that was made but whose answer got lost isn't made twice.
        using var created = await Send(HttpMethod.Post, $"{EventsUrl}?upsertOnUid=true", accessToken, body, ct);
        return await Id(created, ct);
    }

    public async Task Remove(string accessToken, string id, CancellationToken ct = default)
    {
        using var response = await Send(HttpMethod.Delete, $"{EventsUrl}/{Uri.EscapeDataString(id)}", accessToken, null, ct);
        if (response.StatusCode != HttpStatusCode.NotFound) response.EnsureSuccessStatusCode();
    }

    private static async Task<string> Id(HttpResponseMessage response, CancellationToken ct)
    {
        response.EnsureSuccessStatusCode();
        var made = await response.Content.ReadFromJsonAsync<IntervalsIcuEventId>(ct) ?? throw new InvalidOperationException("The intervals.icu event was null");
        return made.Id.ToString(CultureInfo.InvariantCulture);
    }

    /// <summary>A line per step: what it is, how long, and the target ("- Work 4m 70-80% HR").</summary>
    public static string Text(IReadOnlyList<PlannedWorkoutStep> steps) => string.Join('\n', steps.Select(Line));

    private static string Line(PlannedWorkoutStep step)
    {
        var name = step.Marker switch
        {
            SetMarker.WarmUp => "Warmup",
            SetMarker.Recovery => "Recovery",
            SetMarker.CoolDown => "Cooldown",
            _ => "Ride",
        };
        // A minute is "m" there and a metre "mtr".
        var length = step.Duration is { } time && time > TimeSpan.Zero
            ? Time(time)
            : string.Create(CultureInfo.InvariantCulture, $"{Math.Round((step.Km ?? 0) * 1000)}mtr");
        return $"- {name} {length}{Target(step)}";
    }

    private static string Time(TimeSpan time)
    {
        var text = new StringBuilder();
        if ((int)time.TotalHours > 0) text.Append(CultureInfo.InvariantCulture, $"{(int)time.TotalHours}h");
        if (time.Minutes > 0) text.Append(CultureInfo.InvariantCulture, $"{time.Minutes}m");
        if (time.Seconds > 0 || text.Length == 0) text.Append(CultureInfo.InvariantCulture, $"{Math.Max(1, time.Seconds)}s");
        return text.ToString();
    }

    private static string Target(PlannedWorkoutStep step) => step switch
    {
        { HeartRate: { LowPercent: { } low, HighPercent: { } high } } => string.Create(CultureInfo.InvariantCulture, $" {low}-{high}% HR"),
        { HeartRate: { } zone } => string.Create(CultureInfo.InvariantCulture, $" Z{zone.Zone} HR"),
        { PaceSeconds: { } pace } => string.Create(CultureInfo.InvariantCulture, $" {pace / 60}:{pace % 60:00}/km Pace"),
        _ => "",
    };

    private async Task<HttpResponseMessage> Send(HttpMethod method, string url, string accessToken, IntervalsIcuEvent? body, CancellationToken ct)
    {
        using var request = new HttpRequestMessage(method, url);
        request.Headers.Authorization = IntervalsIcuActivitySource.Authorization(accessToken);
        if (body is not null) request.Content = JsonContent.Create(body);
        var response = await http.SendAsync(request, ct);
        if (response.StatusCode is not (HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden)) return response;
        response.Dispose();
        // Also someone who signed in before Bloom asked for the calendar, or unticked it.
        throw new ActivitySourceAccessRevokedException("intervals.icu doesn't let Bloom change the calendar. Connect it again in Profile → Connected apps.");
    }
}
