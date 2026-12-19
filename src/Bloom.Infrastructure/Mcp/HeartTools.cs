using System.ComponentModel;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Health;
using Bloom.Application.Insights;
using Bloom.Application.LoggedWorkouts;
using Bloom.Application.Users;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.Users.ValueObjects;
using ModelContextProtocol;
using ModelContextProtocol.Server;

namespace Bloom.Infrastructure.Mcp;

/// <summary>A stretch of one stage, minutes after falling asleep; neighbouring stretches of the same stage are joined.</summary>
public sealed record McpSleepStage(string Stage, int StartMin, int EndMin);

public sealed record McpSleepNight(
    DateTimeOffset Bedtime, DateTimeOffset WakeTime, int AsleepMin, int? AwakeMin, int? LightMin, int? DeepMin, int? RemMin,
    IReadOnlyList<McpSleepStage> Stages);

/// <param name="Night">Null when nothing was recorded for that morning.</param>
public sealed record McpSleepNightOutput(DateOnly Date, McpSleepNight? Night);

/// <param name="Sets">Per set peak and average, once the workout has a recording; null when Heart rate per set is off.</param>
/// <param name="Confirmed">The set peaks are the ones the user confirmed (false: Bloom's guess).</param>
/// <param name="Curve">The recording averaged per five minutes.</param>
public sealed record McpWorkoutHeartRate(
    DateTime? StartedAt, int Seconds, int? AvgBpm, int? MaxBpm, IReadOnlyList<WorkoutHeartRatePoint> Curve,
    bool? Confirmed, IReadOnlyList<SetHeartRateData>? Sets);

/// <summary>Sleep nights, heart rate over a day or a workout, VO2 max and heart-rate zones (#292). Health data module; curves are summarised.</summary>
[McpServerToolType]
public sealed class HeartTools
{
    private const int CurveStepS = 300;

    [McpServerTool(Name = "get_sleep_night", ReadOnly = true), Description(
        "One night's sleep that ended on a morning: bed and wake times, time asleep, awake, light, deep and REM, and the stages over time " +
        "(minutes after falling asleep). Night is null when nothing was recorded.")]
    public static async Task<McpSleepNightOutput> SleepNight(
        IUseCase<GetSleepNightInput, GetSleepNightOutput> sleep,
        [Description("The morning of waking up, yyyy-MM-dd; today when left out.")] string? date = null,
        CancellationToken ct = default)
    {
        var day = McpArguments.OptionalDate(date) ?? DateOnly.FromDateTime(DateTime.UtcNow);
        var night = (await sleep.Execute(new GetSleepNightInput(day), ct)).Night;
        if (night is null) return new McpSleepNightOutput(day, null);

        var stages = new List<McpSleepStage>();
        foreach (var s in night.Stages)
        {
            if (stages.Count > 0 && stages[^1].Stage == s.Stage.ToString() && stages[^1].EndMin >= s.StartMin)
                stages[^1] = stages[^1] with { EndMin = s.EndMin };
            else stages.Add(new McpSleepStage(s.Stage.ToString(), s.StartMin, s.EndMin));
        }
        return new McpSleepNightOutput(day, new McpSleepNight(
            night.Start, night.End, night.AsleepMin, night.AwakeMin, night.LightMin, night.DeepMin, night.RemMin, stages));
    }

    [McpServerTool(Name = "get_heart_rate_day", ReadOnly = true), Description(
        "The heart rate over one local day, averaged per five minutes (minute after midnight and bpm), with the day's average, lowest and highest. " +
        "Empty when the day has no readings.")]
    public static Task<GetHeartRateDayOutput> HeartRateDay(
        IUseCase<GetHeartRateDayInput, GetHeartRateDayOutput> day,
        [Description("yyyy-MM-dd; today when left out.")] string? date = null,
        [Description("IANA time zone whose midnight starts the day, e.g. Europe/Brussels; UTC when left out.")] string? timeZone = null,
        CancellationToken ct = default) =>
        day.Execute(new GetHeartRateDayInput(McpArguments.OptionalDate(date) ?? DateOnly.FromDateTime(DateTime.UtcNow), timeZone), ct);

    [McpServerTool(Name = "get_workout_heart_rate", ReadOnly = true), Description(
        "The heart rate of a workout with a device recording: average and highest, the curve per five minutes and, per set, the peak and average " +
        "(with the set's exercise and set order; Bloom's guess until confirmed, see confirm_set_heart_rate_peaks). Empty without a recording.")]
    public static async Task<McpWorkoutHeartRate> WorkoutHeartRate(
        IUseCase<GetWorkoutHeartRateInput, GetWorkoutHeartRateOutput> heartRate,
        IUseCase<GetWorkoutSetHeartRateInput, GetWorkoutSetHeartRateOutput> perSet,
        IUseCase<GetUserPreferencesInput, GetUserPreferencesOutput> preferences,
        [Description("The workout's id, from list_workouts.")] Guid id,
        CancellationToken ct)
    {
        var hr = await heartRate.Execute(new GetWorkoutHeartRateInput(id), ct);
        var curve = hr.Points
            .GroupBy(p => p.Second / CurveStepS)
            .Select(g => new WorkoutHeartRatePoint(g.Key * CurveStepS, (int)Math.Round(g.Average(p => p.Bpm))))
            .ToList();
        if (hr.StartedAt is null || !(await preferences.Execute(new GetUserPreferencesInput(), ct)).Preferences.SetHeartRate)
            return new McpWorkoutHeartRate(hr.StartedAt, hr.Seconds, hr.AvgBpm, hr.MaxBpm, curve, null, null);
        var sets = await perSet.Execute(new GetWorkoutSetHeartRateInput(id), ct);
        return new McpWorkoutHeartRate(hr.StartedAt, hr.Seconds, hr.AvgBpm, hr.MaxBpm, curve, sets.Confirmed, sets.Sets);
    }

    [McpServerTool(Name = "confirm_set_heart_rate_peaks"), Description(
        "Saves which moment of a workout's recording belongs to which set, so the set heart rates stay as they are. Without 'peaks' Bloom's own " +
        "guess (as get_workout_heart_rate shows it) is saved; with peaks they replace what was saved (an empty list forgets them).")]
    public static async Task<McpWorkoutHeartRate> ConfirmPeaks(
        IUseCase<ConfirmSetHeartRatePeaksInput> confirm,
        IUseCase<GetWorkoutSetHeartRateInput, GetWorkoutSetHeartRateOutput> perSet,
        IUseCase<GetWorkoutHeartRateInput, GetWorkoutHeartRateOutput> heartRate,
        IUseCase<GetUserPreferencesInput, GetUserPreferencesOutput> preferences,
        [Description("The workout's id.")] Guid id,
        [Description("One per set: exerciseOrder and setOrder as in get_workout_heart_rate, and the second of the recording it peaked at.")]
        IReadOnlyList<McpSetPeak>? peaks = null,
        CancellationToken ct = default)
    {
        var chosen = peaks?.Select(p => new SetHeartRatePeak(p.ExerciseOrder, p.SetOrder, p.Second)).ToList()
            ?? (await perSet.Execute(new GetWorkoutSetHeartRateInput(id), ct)).Sets
                .Select(s => new SetHeartRatePeak(s.ExerciseOrder, s.SetOrder, s.Second)).ToList();
        await confirm.Execute(new ConfirmSetHeartRatePeaksInput(id, chosen), ct);
        return await WorkoutHeartRate(heartRate, perSet, preferences, id, ct);
    }

    [McpServerTool(Name = "get_vo2_max", ReadOnly = true), Description(
        "The VO2 max (ml/kg/min): the watch's value shown in get_health_metrics, else an estimate from the best run of the last 90 days " +
        "with the effort it comes from. Enabled is false when the estimate or Cardio is off.")]
    public static Task<GetVo2MaxEstimateOutput> Vo2Max(
        IUseCase<GetVo2MaxEstimateInput, GetVo2MaxEstimateOutput> vo2,
        [Description("yyyy-MM-dd; today when left out.")] string? today = null,
        CancellationToken ct = default) =>
        vo2.Execute(new GetVo2MaxEstimateInput(McpArguments.OptionalDate(today) ?? DateOnly.FromDateTime(DateTime.UtcNow)), ct);

    [McpServerTool(Name = "get_heart_rate_zones", ReadOnly = true), Description(
        "The heart-rate zones in use (method, max, resting and threshold heart rate, the upper bpm of zones 1 to 4) and what automatic zones would be.")]
    public static Task<GetHeartRateZonesOutput> Zones(IUseCase<GetHeartRateZonesInput, GetHeartRateZonesOutput> zones, CancellationToken ct) =>
        zones.Execute(new GetHeartRateZonesInput(), ct);

    [McpServerTool(Name = "set_heart_rate_zones"), Description(
        "Sets the heart-rate zones. Method MaxHr needs maxHr, HeartRateReserve needs maxHr and restingHr, Lthr needs lthr; Automatic needs nothing. " +
        "Training load (TRIMP) and zone times follow the new zones.")]
    public static async Task<UpdateHeartRateZonesOutput> SetZones(
        IUseCase<UpdateHeartRateZonesInput, UpdateHeartRateZonesOutput> update,
        [Description("Automatic, MaxHr, HeartRateReserve or Lthr.")] string method,
        [Description("Maximum heart rate, bpm.")] int? maxHr = null,
        [Description("Resting heart rate, bpm.")] int? restingHr = null,
        [Description("Lactate-threshold heart rate, bpm.")] int? lthr = null,
        [Description("Optional own upper bpm of zones 1 to 4 instead of the method's.")] int[]? upperBounds = null,
        CancellationToken ct = default) =>
        await update.Execute(new UpdateHeartRateZonesInput(
            Enum.TryParse<HeartRateZoneMethod>(method, ignoreCase: true, out var parsed) && Enum.IsDefined(parsed) ? parsed
                : throw new McpException($"Method is one of: {string.Join(", ", Enum.GetNames<HeartRateZoneMethod>())}."),
            maxHr, restingHr, lthr, upperBounds), ct);

    [McpServerTool(Name = "reset_heart_rate_zones"), Description("Drops the user's own zones and goes back to automatic ones.")]
    public static async Task<GetHeartRateZonesOutput> ResetZones(
        IUseCase<ClearHeartRateZonesInput, ClearHeartRateZonesOutput> clear,
        IUseCase<GetHeartRateZonesInput, GetHeartRateZonesOutput> zones,
        CancellationToken ct)
    {
        await clear.Execute(new ClearHeartRateZonesInput(), ct);
        return await zones.Execute(new GetHeartRateZonesInput(), ct);
    }
}

public sealed record McpSetPeak(int ExerciseOrder, int SetOrder, int Second);
