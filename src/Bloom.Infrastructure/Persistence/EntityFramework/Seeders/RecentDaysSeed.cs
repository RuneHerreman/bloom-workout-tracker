using Bloom.Domain.Body;
using Bloom.Domain.Exercises;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.Health;
using Bloom.Domain.Health.ValueObjects;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Domain.Users;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Seeders;

/// <summary>
/// The dev user's last three weeks, counted back from the day it is seeded, so Insights has something to draw: heart
/// rate a minute apart, a night's sleep with stages, a weigh-in a day, two weeks of complete food days, and three
/// sessions with a watch recording (two lifting, one run) that show on the heart-rate day's activity row. Times are
/// on a UTC+1 clock (Brussels in winter). Deterministic: the same day seeds the same data.
/// </summary>
internal static class RecentDaysSeed
{
    private const int Days = 21;
    private const int FoodDays = 14;
    private static readonly TimeSpan Offset = TimeSpan.FromHours(1);

    internal sealed record Seed(
        List<HeartRateDay> HeartRate, List<SleepSession> Sleep, List<BodyMeasurement> Weights,
        List<FoodDay> Food, List<LoggedWorkout> Workouts);

    private sealed record Session(int DaysAgo, TimeOnly Start, int Minutes, bool Run, int Kcal);

    private static readonly Session[] Sessions =
    [
        new(6, new TimeOnly(18, 0), 70, Run: false, 420),
        new(4, new TimeOnly(17, 30), 52, Run: true, 610),
        new(2, new TimeOnly(18, 10), 65, Run: false, 400),
    ];

    public static Seed Build(UserId userId, IReadOnlyCollection<Exercise> catalog, DateTime nowUtc)
    {
        var random = new Random(42);
        var today = DateOnly.FromDateTime(nowUtc + Offset);
        var first = today.AddDays(-(Days - 1));

        // Sleep: in bed around 23:15 the evening before, up around 07:00 (local), in ninety-minute cycles.
        var nights = new List<(DateTime Start, DateTime End)>();
        var sleep = new List<SleepSession>();
        for (var day = first; day <= today; day = day.AddDays(1))
        {
            var bed = Utc(day.AddDays(-1), new TimeOnly(22, 50).AddMinutes(random.Next(0, 55)));
            var wake = Utc(day, new TimeOnly(6, 35).AddMinutes(random.Next(0, 55)));
            if (wake > nowUtc) continue;
            nights.Add((bed, wake));
            var (stages, mins) = Stages(bed, wake, random);
            sleep.Add(SleepSession.Create(userId, HealthDataSource.Manual, $"seed-sleep-{day:yyyy-MM-dd}", bed, wake, (int)Offset.TotalMinutes,
                asleepMin: mins[SleepStageKind.Light] + mins[SleepStageKind.Deep] + mins[SleepStageKind.Rem],
                awakeMin: mins[SleepStageKind.Awake], lightMin: mins[SleepStageKind.Light], deepMin: mins[SleepStageKind.Deep],
                remMin: mins[SleepStageKind.Rem], efficiencyPct: 90 + random.Next(0, 7), score: 72 + random.Next(0, 20), stages: stages));
        }

        // Sessions with the watch's recording, so their time and heart rate are known.
        var bench = Find(catalog, ExerciseType.Strength, "Bench Press");
        var row = Find(catalog, ExerciseType.Strength, "Lat Pulldown");
        var run = Find(catalog, ExerciseType.Cardio, "Run");
        var workouts = new List<LoggedWorkout>();
        var active = new List<(DateTime Start, DateTime End, bool Run)>();
        foreach (var s in Sessions)
        {
            var start = Utc(today.AddDays(-s.DaysAgo), s.Start);
            var end = start.AddMinutes(s.Minutes);
            if (end > nowUtc) continue;
            List<LoggedExercise> exercises = s.Run
                ? run is { } r ? [LoggedExercise.Create(r, 1, [LoggedSet.CreateCardio(1, TimeSpan.FromMinutes(s.Minutes), 9.4m, DistanceUnit.Km)])] : []
                : [.. new[] { bench, row }.OfType<ExerciseId>().Select((id, i) => LoggedExercise.Create(id, i + 1,
                    [.. Enumerable.Range(1, 4).Select(n => LoggedSet.CreateStrength(n, 8, i == 0 ? 70m : 55m, WeightUnit.Kg, rir: 2))]))];
            if (exercises.Count == 0) continue;
            var workout = LoggedWorkout.Create(userId, s.Run ? "Evening run" : "Push", exercises, loggedAt: start);
            workout.AttachActivity(WorkoutActivity.Create("seed", $"seed-{s.DaysAgo}", start, s.Minutes * 60, s.Run ? 152 : 124, s.Kcal));
            workouts.Add(workout);
            active.Add((start, end, s.Run));
        }

        // Heart rate a minute apart per UTC day, up to now: low and steady asleep, higher during a session.
        var heartRate = new List<HeartRateDay>();
        for (var day = first.AddDays(-1); day <= today; day = day.AddDays(1))
        {
            var midnight = day.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc);
            var offsets = new List<int>();
            var bpm = new List<int>();
            for (var s = 0; s < 86_400; s += 60)
            {
                var at = midnight.AddSeconds(s);
                if (at > nowUtc) break;
                var minute = s / 60;
                var session = active.FirstOrDefault(a => at >= a.Start && at < a.End);
                double value;
                if (session != default)
                {
                    var into = (at - session.Start).TotalMinutes;
                    value = session.Run
                        ? 125 + Math.Min(30, into * 3) + 6 * Math.Sin(into / 4)
                        : 105 + 25 * Math.Max(0, Math.Sin(into / 2.2)) + Math.Min(10, into / 3);
                }
                else if (nights.Any(n => at >= n.Start && at < n.End)) value = 53 + 3 * Math.Sin(minute / 17.0);
                else value = 72 + 8 * Math.Sin(minute / 41.0) + (random.Next(0, 40) == 0 ? 18 : 0);
                offsets.Add(s);
                bpm.Add((int)Math.Round(value + random.Next(-2, 3)));
            }
            if (bpm.Count > 0) heartRate.Add(HeartRateDay.Create(userId, day, HealthDataSource.Manual, HeartRateSamples.Create(offsets, bpm)));
        }

        // A weigh-in each morning, drifting down half a kilo over the three weeks.
        var weights = new List<BodyMeasurement>();
        for (var (day, i) = (first, 0); day <= today; day = day.AddDays(1), i++)
            weights.Add(BodyMeasurement.Create(userId, day, Math.Round(80.6m - i * 0.025m + (decimal)(random.NextDouble() - 0.5) * 0.6m, 1), null, BodyMeasurementSource.Manual));

        // Two weeks of meals; past days complete, today still going.
        var food = new List<FoodDay>();
        var meals = new (string Name, TimeOnly At, int Kcal, int P, int C, int F)[]
        {
            ("Oats with yoghurt and berries", new TimeOnly(8, 0), 520, 32, 70, 12),
            ("Chicken wrap", new TimeOnly(12, 30), 640, 45, 62, 20),
            ("Protein shake and banana", new TimeOnly(16, 0), 280, 28, 32, 4),
            ("Salmon, rice and greens", new TimeOnly(19, 0), 720, 42, 78, 24),
        };
        for (var day = today.AddDays(-(FoodDays - 1)); day <= today; day = day.AddDays(1))
        {
            var foodDay = FoodDay.Create(userId, day);
            var scale = 0.85m + (decimal)random.NextDouble() * 0.35m;
            foreach (var m in meals)
            {
                var at = Utc(day, m.At);
                if (at > nowUtc) continue;
                foodDay.QuickAdd(null, m.Name, Nutrients.Create(Math.Round(m.Kcal * scale), Math.Round(m.P * scale), Math.Round(m.C * scale), Math.Round(m.F * scale)), at);
            }
            if (day == today) foodDay.SetStatus(FoodDayStatus.Incomplete);
            if (foodDay.Entries.Count > 0) food.Add(foodDay);
        }

        return new Seed(heartRate, sleep, weights, food, workouts);
    }

    private static DateTime Utc(DateOnly day, TimeOnly local) => DateTime.SpecifyKind(day.ToDateTime(local) - Offset, DateTimeKind.Utc);

    private static ExerciseId? Find(IReadOnlyCollection<Exercise> catalog, ExerciseType type, string name) =>
        (catalog.FirstOrDefault(e => !e.IsCustom && e.Type == type && e.Name.Value.Equals(name, StringComparison.OrdinalIgnoreCase))
         ?? catalog.FirstOrDefault(e => !e.IsCustom && e.Type == type && e.Name.Value.Contains(name, StringComparison.OrdinalIgnoreCase)))?.Id;

    /// <summary>Ninety-minute cycles: light, deep early in the night, REM later, a short wake between some.</summary>
    private static (SleepStages Stages, Dictionary<SleepStageKind, int> Minutes) Stages(DateTime bed, DateTime wake, Random random)
    {
        var spans = new List<SleepStageSpan>();
        var minutes = Enum.GetValues<SleepStageKind>().ToDictionary(k => k, _ => 0);
        var length = (int)(wake - bed).TotalSeconds;
        var at = 0;
        for (var cycle = 0; at < length; cycle++)
        {
            var deep = Math.Max(5, 30 - cycle * 7);
            var rem = Math.Min(35, 10 + cycle * 6);
            foreach (var (kind, mins) in new[] { (SleepStageKind.Light, 45 + random.Next(0, 10)), (SleepStageKind.Deep, deep), (SleepStageKind.Rem, rem), (SleepStageKind.Awake, cycle % 2 == 1 ? 4 : 0) })
            {
                if (mins == 0 || at >= length) continue;
                var end = Math.Min(length, at + mins * 60);
                spans.Add(new SleepStageSpan(kind, at, end));
                minutes[kind] += (end - at) / 60;
                at = end;
            }
        }
        return (SleepStages.Create(spans), minutes);
    }
}
