using Bloom.Application.Contracts;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Insights;

/// <summary>What one point of a series covers.</summary>
public enum InsightBucket
{
    Day,
    Week,
    Month,
}

/// <summary>The period and unit maths every Insights series shares. Days are the person's own days (see <see cref="TrainingSetData.Day"/>), weeks start on Monday.</summary>
public static class InsightSeries
{
    /// <summary>A day per point stops being readable well before this.</summary>
    public const int MaxDailyPoints = 400;

    private const decimal MilesToKm = 1.609344m;

    /// <summary>Past this many reps to failure a set is scored as this many (same as the frontend's e1rm).</summary>
    private const int MaxReps = 15;

    /// <summary>
    /// The period to show: <paramref name="from"/> null means everything, from the first logged set. Never starts before
    /// that first set, so "All" doesn't draw years of empty buckets.
    /// </summary>
    public static (DateOnly From, DateOnly To) Period(DateOnly? from, DateOnly to, InsightBucket bucket, IReadOnlyList<TrainingSetData> sets)
    {
        var first = sets.Count == 0 ? to : sets[0].Day;
        var start = from is { } f && f > first ? f : first;
        if (start > to) start = to;
        if (from is { } asked && asked > to)
            throw new BloomGeneralException("'from' must be on or before 'to'.");
        if (bucket == InsightBucket.Day && to.DayNumber - start.DayNumber + 1 > MaxDailyPoints)
            throw new BloomGeneralException($"Use weeks or months for more than {MaxDailyPoints} days.");
        return (start, to);
    }

    public static DateOnly StartOf(DateOnly day, InsightBucket bucket) => bucket switch
    {
        InsightBucket.Week => day.AddDays(-(((int)day.DayOfWeek + 6) % 7)),
        InsightBucket.Month => new DateOnly(day.Year, day.Month, 1),
        _ => day,
    };

    /// <summary>The start of every bucket that touches [from, to], oldest first.</summary>
    public static List<DateOnly> Buckets(DateOnly from, DateOnly to, InsightBucket bucket)
    {
        var starts = new List<DateOnly>();
        for (var d = StartOf(from, bucket); d <= to; d = bucket switch
        {
            InsightBucket.Week => d.AddDays(7),
            InsightBucket.Month => d.AddMonths(1),
            _ => d.AddDays(1),
        })
            starts.Add(d);
        return starts;
    }

    public static bool InPeriod(TrainingSetData set, DateOnly from, DateOnly to) => set.Day >= from && set.Day <= to;

    public static bool IsWorking(TrainingSetData set) => set.Marker != SetMarker.WarmUp;

    /// <summary>The weight moved; for a bodyweight exercise its total load.</summary>
    public static decimal Kg(TrainingSetData set) =>
        set.TotalKg ?? 0;

    public static decimal Km(TrainingSetData set) =>
        set.Distance is not { } d ? 0 : d.Unit == DistanceUnit.Miles ? d.Value * MilesToKm : d.Value;

    /// <summary>Seconds per km; null without a distance or a time.</summary>
    public static decimal? Pace(decimal km, decimal minutes) => km > 0 && minutes > 0 ? decimal.Round(minutes * 60 / km, 0) : null;

    /// <summary>
    /// The estimated one rep max of a set: the mean of Epley and Brzycki at reps + reps in reserve (no RIR counts as
    /// failure), capped at <see cref="MaxReps"/>. Must give the same number as <c>e1rm</c> in the frontend's bodyMath.ts.
    /// </summary>
    public static decimal E1rm(decimal kg, int reps, int? rir)
    {
        if (kg <= 0 || reps <= 0) return 0;
        var r = Math.Min(reps + Math.Max(0, rir ?? 0), MaxReps);
        if (r <= 1) return kg;
        var epley = 1 + r / 30m;
        var brzycki = 36m / (37 - r);
        return kg * (epley + brzycki) / 2;
    }

    public static decimal? Mean(IReadOnlyCollection<decimal> values) => values.Count == 0 ? null : values.Average();
}
