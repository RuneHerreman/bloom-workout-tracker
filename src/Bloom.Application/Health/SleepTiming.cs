namespace Bloom.Application.Health;

/// <summary>One sleep as the timing maths needs it. <paramref name="Date"/> is the local date of waking up.</summary>
/// <param name="UtcOffsetMinutes">The local offset stored with the sleep: local time is UTC plus this.</param>
/// <param name="Awake">Stretches inside the sleep the source called awake, in seconds after its start.</param>
public sealed record SleepSpan(DateTime StartUtc, DateTime EndUtc, int UtcOffsetMinutes, DateOnly Date, IReadOnlyList<(int StartS, int EndS)> Awake)
{
    public DateTime LocalEnd => EndUtc.AddMinutes(UtcOffsetMinutes);

    /// <summary>A sleep that ends after noon local time is a nap, not the night (the rule of #317).</summary>
    public bool IsNight => LocalEnd.TimeOfDay < SleepTiming.NapFrom;
}

public enum SleepTimingGap
{
    /// <summary>Fewer nights than it takes.</summary>
    NeedsNights,
    /// <summary>More than two nights in a row missing.</summary>
    GapInNights,
}

/// <param name="Value">100 is perfectly regular, 0 what random sleep gives (below 0: more often opposite than not); null when there is none (see <paramref name="Gap"/>).</param>
/// <param name="Nights">Nights found in the window.</param>
/// <param name="NightsNeeded">How many more it takes; 0 unless the gap is <see cref="SleepTimingGap.NeedsNights"/>.</param>
public sealed record RegularityResult(double? Value, int Nights, int NightsNeeded, SleepTimingGap? Gap);

/// <param name="Minutes">Between mid-sleep on free days and on workdays, always positive.</param>
/// <param name="WorkdayMid">Local clock minutes after midnight.</param>
/// <param name="FreeDayMid">Local clock minutes after midnight.</param>
public sealed record SocialJetlagResult(int? Minutes, int? WorkdayMid, int? FreeDayMid, int WorkdayNights, int FreeNights);

/// <summary>
/// How regular sleep is, and how far free days drift from workdays (#323). Pure.
/// <list type="bullet">
/// <item>Sleep Regularity Index (Phillips et al. 2017; Windred et al. 2024): the share of minutes that are in the same state, asleep or
/// awake, as the same minute a day earlier, over the last 14 nights, scaled as 2 × share − 100: 100 is perfectly regular, 0 is random.
/// The scaling is what makes it comparable with published values. Naps are sleep like any other.</item>
/// <item>Social jetlag (Wittmann et al. 2006): the gap between mid-sleep on free days (Saturday and Sunday mornings) and workdays,
/// over the last 4 weeks. Only nights count, so a nap can't move mid-sleep.</item>
/// </list>
/// Local times come from the offset stored with each sleep, so a flight or daylight saving doesn't shift anything by itself.
/// </summary>
public static class SleepTiming
{
    public static readonly TimeSpan NapFrom = TimeSpan.FromHours(12);
    public const int WindowNights = 14;
    public const int MinNights = 5;
    public const int MaxMissingInARow = 2;
    public const int SocialJetlagDays = 28;
    public const int MinWorkdayNights = 3;
    public const int MinFreeNights = 2;

    private const int DayMinutes = 1440;
    private static readonly DateTime Epoch = DateTime.UnixEpoch;

    /// <summary>SRI over the <see cref="WindowNights"/> nights up to and including <paramref name="today"/>.</summary>
    public static RegularityResult Regularity(IReadOnlyList<SleepSpan> sessions, DateOnly today)
    {
        var dates = Enumerable.Range(0, WindowNights).Select(i => today.AddDays(i - (WindowNights - 1))).ToList();
        var hasNight = dates.Select(d => sessions.Any(s => s.Date == d && s.IsNight)).ToList();
        var nights = hasNight.Count(h => h);
        if (nights < MinNights) return new RegularityResult(null, nights, MinNights - nights, SleepTimingGap.NeedsNights);
        if (LongestRun(hasNight, false) > MaxMissingInARow) return new RegularityResult(null, nights, 0, SleepTimingGap.GapInNights);

        // The record day of a wake date runs from the noon before to that noon, so a night is never cut in two.
        var known = dates.Select(d => sessions.Any(s => s.Date == d)).ToList();
        var origin = DayStart(dates[0]) - DayMinutes / 2;
        var asleep = new bool[(WindowNights + 1) * DayMinutes];
        foreach (var s in sessions) MarkAsleep(asleep, origin, s);

        long same = 0, total = 0;
        for (var i = 0; i < WindowNights - 1; i++)
        {
            if (!known[i] || !known[i + 1]) continue;
            for (var m = i * DayMinutes; m < (i + 1) * DayMinutes; m++)
            {
                total++;
                if (asleep[m] == asleep[m + DayMinutes]) same++;
            }
        }
        return total == 0
            ? new RegularityResult(null, nights, 0, SleepTimingGap.NeedsNights)
            : new RegularityResult(200d * same / total - 100, nights, 0, null);
    }

    /// <summary>The SRI of each of the last <paramref name="days"/> days, oldest first, each over the 14 nights up to it.</summary>
    public static IReadOnlyList<(DateOnly Date, double? Value)> RegularityTrend(IReadOnlyList<SleepSpan> sessions, DateOnly today, int days) =>
        [.. Enumerable.Range(0, days).Select(i => today.AddDays(i - (days - 1))).Select(d => (d, Regularity(sessions, d).Value))];

    /// <summary>Mid-sleep on free days (nights ending on a Saturday or Sunday) against workdays, over the last 4 weeks.</summary>
    public static SocialJetlagResult SocialJetlag(IReadOnlyList<SleepSpan> sessions, DateOnly today)
    {
        var from = today.AddDays(-(SocialJetlagDays - 1));
        var nights = sessions
            .Where(s => s.IsNight && s.Date >= from && s.Date <= today)
            .GroupBy(s => s.Date)
            .Select(g => g.MaxBy(s => s.EndUtc - s.StartUtc)!)
            .ToList();
        // Minutes after the noon before, so a mid-sleep around midnight doesn't wrap.
        double[] Mids(bool free) => [.. nights.Where(n => (n.Date.DayOfWeek is DayOfWeek.Saturday or DayOfWeek.Sunday) == free).Select(MidSleepAfterNoon)];
        var (work, rest) = (Mids(false), Mids(true));
        if (work.Length < MinWorkdayNights || rest.Length < MinFreeNights) return new SocialJetlagResult(null, null, null, work.Length, rest.Length);
        var (meanWork, meanRest) = (work.Average(), rest.Average());
        return new SocialJetlagResult((int)Math.Round(Math.Abs(meanRest - meanWork)), Clock(meanWork), Clock(meanRest), work.Length, rest.Length);
    }

    private static int Clock(double minutesAfterNoon) => (int)(Math.Round(minutesAfterNoon + DayMinutes / 2d) % DayMinutes + DayMinutes) % DayMinutes;

    private static double MidSleepAfterNoon(SleepSpan s)
    {
        var mid = LocalMinute(s.StartUtc, s.UtcOffsetMinutes) / 2d + LocalMinute(s.EndUtc, s.UtcOffsetMinutes) / 2d;
        return ((mid - DayMinutes / 2d) % DayMinutes + DayMinutes) % DayMinutes;
    }

    private static void MarkAsleep(bool[] asleep, long origin, SleepSpan s)
    {
        var start = LocalMinute(s.StartUtc, s.UtcOffsetMinutes);
        var end = LocalMinute(s.EndUtc, s.UtcOffsetMinutes);
        for (var m = Math.Max(start, origin); m < Math.Min(end, origin + asleep.Length); m++) asleep[m - origin] = true;
        foreach (var (a, b) in s.Awake)
            for (var m = Math.Max(start + a / 60, origin); m < Math.Min(start + (b + 59) / 60, Math.Min(end, origin + asleep.Length)); m++) asleep[m - origin] = false;
    }

    private static long LocalMinute(DateTime utc, int offsetMinutes) => (long)Math.Floor((utc - Epoch).TotalMinutes) + offsetMinutes;

    private static long DayStart(DateOnly date) => (long)(date.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc) - Epoch).TotalMinutes;

    private static int LongestRun(IReadOnlyList<bool> flags, bool value)
    {
        int best = 0, run = 0;
        foreach (var f in flags) { run = f == value ? run + 1 : 0; best = Math.Max(best, run); }
        return best;
    }
}
