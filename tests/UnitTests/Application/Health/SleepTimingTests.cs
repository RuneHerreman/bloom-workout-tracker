using Bloom.Application.Health;

namespace UnitTests.Application.Health;

/// <summary>#323: Sleep Regularity Index and social jetlag from sleep start and end in local time.</summary>
public sealed class SleepTimingTests
{
    // A Friday.
    private static readonly DateOnly Today = new(2026, 12, 18);

    /// <summary>A sleep from <paramref name="bedHour"/> (the evening before, or the same day when after midnight) for <paramref name="hours"/>.</summary>
    private static SleepSpan Sleep(DateOnly wakeDate, double bedHour, double hours, int offset = 60, (int, int)[]? awake = null)
    {
        var bed = wakeDate.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc).AddHours(bedHour).AddMinutes(-offset);
        return new SleepSpan(bed, bed.AddHours(hours), offset, wakeDate, awake ?? []);
    }

    private static List<SleepSpan> Nights(int count, Func<DateOnly, SleepSpan> night) =>
        [.. Enumerable.Range(0, count).Select(i => night(Today.AddDays(-i)))];

    [Fact]
    public void The_same_night_every_night_is_perfectly_regular()
    {
        var sessions = Nights(14, d => Sleep(d, -1, 8));   // 23:00 to 07:00

        Assert.Equal(100, SleepTiming.Regularity(sessions, Today).Value!.Value, 6);
    }

    [Fact]
    public void Sleep_shifted_by_twelve_hours_every_other_night_is_far_from_regular()
    {
        // Eight hours of sleep: even opposite sleep leaves the awake hours matching, so it isn't −100 but about −33.
        var sessions = Nights(14, d => (Today.DayNumber - d.DayNumber) % 2 == 0 ? Sleep(d, -1, 8) : Sleep(d, 11, 8));

        Assert.InRange(SleepTiming.Regularity(sessions, Today).Value!.Value, -40, -25);
    }

    [Fact]
    public void A_one_hour_drift_every_second_night_lowers_it_a_little()
    {
        var sessions = Nights(14, d => (Today.DayNumber - d.DayNumber) % 2 == 0 ? Sleep(d, -1, 8) : Sleep(d, 0, 8));

        Assert.InRange(SleepTiming.Regularity(sessions, Today).Value!.Value, 80, 87);
    }

    [Fact]
    public void Fewer_than_five_nights_say_how_many_more_it_takes()
    {
        var result = SleepTiming.Regularity(Nights(3, d => Sleep(d, -1, 8)), Today);

        Assert.Null(result.Value);
        Assert.Equal((3, 2, SleepTimingGap.NeedsNights), (result.Nights, result.NightsNeeded, result.Gap));
    }

    [Fact]
    public void More_than_two_nights_missing_in_a_row_gives_none()
    {
        // 9 nights: today to 3 days ago, then nothing for 3 nights, then 5 more.
        var sessions = Enumerable.Range(0, 14).Where(i => i is < 4 or > 6).Select(i => Sleep(Today.AddDays(-i), -1, 8)).ToList();

        var result = SleepTiming.Regularity(sessions, Today);

        Assert.Null(result.Value);
        Assert.Equal(SleepTimingGap.GapInNights, result.Gap);
    }

    [Fact]
    public void Two_missing_nights_in_a_row_are_fine_and_skipped()
    {
        var sessions = Enumerable.Range(0, 14).Where(i => i is < 4 or > 5).Select(i => Sleep(Today.AddDays(-i), -1, 8)).ToList();

        Assert.Equal(100, SleepTiming.Regularity(sessions, Today).Value!.Value, 6);
    }

    [Fact]
    public void A_nap_counts_as_sleep_but_is_not_a_night()
    {
        var sessions = Nights(14, d => Sleep(d, -1, 8));
        sessions.Add(Sleep(Today.AddDays(-1), 14, 1));  // 14:00 to 15:00 yesterday

        var withNap = SleepTiming.Regularity(sessions, Today);

        Assert.Equal(14, withNap.Nights);
        Assert.True(withNap.Value < 100);           // one nap with no partner a day earlier
        Assert.True(withNap.Value > 99);
    }

    [Fact]
    public void Awake_stretches_inside_a_sleep_count_as_awake()
    {
        // Every night awake from 03:00 to 04:00 (seconds 14400 to 18000 after 23:00): still perfectly regular, but not asleep then.
        var sessions = Nights(14, d => Sleep(d, -1, 8, awake: [(4 * 3600, 5 * 3600)]));
        var plain = Nights(14, d => Sleep(d, -1, 8));
        // One night without the wake-up breaks the match for that hour only.
        sessions[3] = plain[3];

        var value = SleepTiming.Regularity(sessions, Today).Value!.Value;

        Assert.InRange(value, 90, 99.9);
    }

    [Fact]
    public void Local_times_come_from_the_stored_offset_so_a_new_time_zone_is_not_a_shift()
    {
        // Same local night, but the offset changes halfway: 23:00 to 07:00 local on both sides.
        var sessions = Nights(14, d => Sleep(d, -1, 8, offset: d < Today.AddDays(-6) ? 60 : 120));

        Assert.Equal(100, SleepTiming.Regularity(sessions, Today).Value!.Value, 6);
    }

    [Fact]
    public void Weekday_mid_sleep_at_three_and_weekend_at_five_is_two_hours()
    {
        // Wake dates Mon-Fri 23:00-07:00 (mid 03:00); Sat and Sun 01:00-09:00 (mid 05:00).
        var sessions = Enumerable.Range(0, 28).Select(i => Today.AddDays(-i))
            .Select(d => d.DayOfWeek is DayOfWeek.Saturday or DayOfWeek.Sunday ? Sleep(d, 1, 8) : Sleep(d, -1, 8)).ToList();

        var result = SleepTiming.SocialJetlag(sessions, Today);

        Assert.Equal(120, result.Minutes);
        Assert.Equal((3 * 60, 5 * 60), (result.WorkdayMid, result.FreeDayMid));
    }

    [Fact]
    public void A_nap_does_not_change_mid_sleep()
    {
        var sessions = Enumerable.Range(0, 28).Select(i => Today.AddDays(-i))
            .Select(d => d.DayOfWeek is DayOfWeek.Saturday or DayOfWeek.Sunday ? Sleep(d, 1, 8) : Sleep(d, -1, 8)).ToList();
        sessions.AddRange(Enumerable.Range(0, 28).Select(i => Sleep(Today.AddDays(-i), 14, 1.5)));

        Assert.Equal(120, SleepTiming.SocialJetlag(sessions, Today).Minutes);
    }

    [Fact]
    public void Social_jetlag_needs_workdays_and_free_days()
    {
        // Only weekday nights.
        var sessions = Enumerable.Range(0, 28).Select(i => Today.AddDays(-i)).Where(d => d.DayOfWeek is not (DayOfWeek.Saturday or DayOfWeek.Sunday))
            .Select(d => Sleep(d, -1, 8)).ToList();

        Assert.Null(SleepTiming.SocialJetlag(sessions, Today).Minutes);
    }

    [Fact]
    public void The_trend_has_one_value_per_day()
    {
        var sessions = Nights(40, d => Sleep(d, -1, 8));

        var trend = SleepTiming.RegularityTrend(sessions, Today, 14);

        Assert.Equal(14, trend.Count);
        Assert.All(trend, t => Assert.Equal(100, t.Value!.Value, 6));
    }
}
