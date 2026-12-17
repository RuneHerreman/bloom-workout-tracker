using System.Globalization;
using System.IO.Compression;
using System.Security;
using System.Text;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.LoggedWorkouts;
using Bloom.Domain.Exercises;
using Bloom.Domain.Exercises.Enums;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.ActivitySources;

/// <summary>Turns an activity from any source into the workout Bloom logs for it; a recorded track becomes its GPX route.</summary>
public class ActivityWorkoutMapper(IExerciseRepository exerciseRepository, ILogger<ActivityWorkoutMapper> logger)
{
    public static string ExternalId(string source, string activityId) => $"{source}:{activityId}";

    /// <summary>Null when the activity has no workout in Bloom (unknown exercise, no duration).</summary>
    public async Task<CreateLoggedWorkoutInput?> Map(
        string source, SourceActivity activity, IReadOnlyList<ActivityTrackPoint> track, CancellationToken ct = default)
    {
        var exercise = await exerciseRepository.ByName(activity.Exercise, ct);
        if (!exercise.HasValue)
        {
            logger.LogWarning("No exercise '{Exercise}' for {Source} activity {ActivityId}; skipping it", activity.Exercise, source, activity.Id);
            return null;
        }

        LoggedSetInput set;
        string? gpxData = null;

        if (exercise.Value.Type == ExerciseType.Cardio)
        {
            var durationSeconds = activity.MovingSeconds > 0 ? activity.MovingSeconds : activity.ElapsedSeconds;
            if (durationSeconds <= 0)
            {
                logger.LogWarning("{Source} activity {ActivityId} has no duration; skipping it", source, activity.Id);
                return null;
            }

            var distanceKm = Math.Round((decimal)activity.DistanceMeters / 1000m, 2);
            if (distanceKm <= 0m) distanceKm = 0.01m; // a cardio set needs a distance; indoor activities have none

            set = new LoggedSetInput("Cardio", 0, TimeSpan.FromSeconds(durationSeconds), distanceKm, "Km", null, null, null, null);

            if (track.Count > 0)
                gpxData = await BuildGpx(activity.Name, track);
        }
        else
        {
            var setType = exercise.Value.Type == ExerciseType.Plyometric ? "Plyometric" : "Strength";
            set = new LoggedSetInput(setType, 0, null, null, null, 1, 0m, "Kg", null);
        }

        var note = exercise.Value.Type != ExerciseType.Cardio
            ? $"Imported — {activity.ElapsedSeconds / 60} min {activity.Exercise}"
            : null;

        return new CreateLoggedWorkoutInput(
            activity.Name,
            [new LoggedExerciseInput(exercise.Value.Id.Value, 0, [set], gpxData)],
            note,
            activity.StartedAt,
            ExternalId(source, activity.Id),
            ToSessionRpe(activity.PerceivedExertion)
        );
    }

    /// <summary>Perceived exertion is 1-10; round it and ignore anything outside that range.</summary>
    internal static int? ToSessionRpe(double? perceivedExertion)
    {
        if (perceivedExertion is not { } value || double.IsNaN(value) || double.IsInfinity(value)) return null;
        var rounded = (int)Math.Round(value, MidpointRounding.AwayFromZero);
        return rounded is >= 1 and <= 10 ? rounded : null;
    }

    /// <summary>A recorded track as the GPX file Bloom stores on an exercise.</summary>
    public static async Task<string> BuildGpx(string name, IReadOnlyList<ActivityTrackPoint> track)
    {
        var sb = new StringBuilder();
        sb.Append("<?xml version=\"1.0\" encoding=\"UTF-8\"?>");
        sb.Append("<gpx version=\"1.1\" creator=\"Bloom\" xmlns=\"http://www.topografix.com/GPX/1/1\" xmlns:gpxtpx=\"http://www.garmin.com/xmlschemas/TrackPointExtension/v1\">");
        sb.Append(CultureInfo.InvariantCulture, $"<trk><name>{SecurityElement.Escape(name)}</name><trkseg>");

        foreach (var p in track)
        {
            sb.Append(CultureInfo.InvariantCulture, $"<trkpt lat=\"{p.Latitude:F6}\" lon=\"{p.Longitude:F6}\">");
            if (p.Elevation is { } ele) sb.Append(CultureInfo.InvariantCulture, $"<ele>{ele:F1}</ele>");
            sb.Append(CultureInfo.InvariantCulture, $"<time>{p.Time:yyyy-MM-ddTHH:mm:ssZ}</time>");
            AppendSensors(sb, p);
            sb.Append("</trkpt>");
        }

        sb.Append("</trkseg></trk></gpx>");
        return await CompressToBase64(sb.ToString());
    }

    /// <summary>Heart rate, cadence and power go in the Garmin TrackPointExtension, which GPX readers (and Bloom's route processing) understand.</summary>
    private static void AppendSensors(StringBuilder sb, ActivityTrackPoint p)
    {
        if (p.HeartRate is null && p.Cadence is null && p.Power is null) return;

        sb.Append("<extensions><gpxtpx:TrackPointExtension>");
        if (p.HeartRate is { } h) sb.Append(CultureInfo.InvariantCulture, $"<gpxtpx:hr>{h}</gpxtpx:hr>");
        if (p.Cadence is { } c) sb.Append(CultureInfo.InvariantCulture, $"<gpxtpx:cad>{c}</gpxtpx:cad>");
        if (p.Power is { } w) sb.Append(CultureInfo.InvariantCulture, $"<gpxtpx:power>{w}</gpxtpx:power>");
        sb.Append("</gpxtpx:TrackPointExtension></extensions>");
    }

    private static async Task<string> CompressToBase64(string xml)
    {
        var bytes = Encoding.UTF8.GetBytes(xml);
        using var ms = new MemoryStream();
        await using (var gz = new GZipStream(ms, CompressionLevel.Optimal, leaveOpen: true))
            await gz.WriteAsync(bytes);
        return Convert.ToBase64String(ms.ToArray());
    }
}
