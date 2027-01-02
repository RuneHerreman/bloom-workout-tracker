using Bloom.Application.Contracts;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Programs;
using Bloom.Application.SessionPlans;
using Bloom.Domain.Exercises;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.Users.ValueObjects;
using Bloom.Domain.WorkoutTemplates;
using Bloom.Domain.WorkoutTemplates.ValueObjects;

namespace Bloom.Application.ActivitySources;

/// <summary>Which workouts a running program has on which day, as steps for another app's calendar (#354). Pure; the days follow the app's <c>weekSlots</c>.</summary>
public static class PlannedWorkoutCalendar
{
    /// <param name="PlannedOn">The day the program puts it on.</param>
    /// <param name="Date">The day it's on now.</param>
    public sealed record Slot(DateOnly PlannedOn, DateOnly Date, Guid TemplateId, ProgramDayData Day, ProgramWeekData Week);

    /// <summary>The program's workouts from <paramref name="from"/> up to and including <paramref name="to"/>, without the skipped ones.</summary>
    public static IReadOnlyList<Slot> Slots(ProgramData program, DateOnly from, DateOnly to)
    {
        var slots = new List<Slot>();
        if (program.StartDate is not { } start) return slots;
        // A workout moves within its week, so one planned outside the period can be on a day in it.
        for (var on = from.AddDays(-6); on <= to.AddDays(6); on = on.AddDays(1))
        {
            // Race day is the race.
            if (on < start || on >= program.EndDate) continue;
            if (program.Days.FirstOrDefault(d => d.Weekday == on.DayOfWeek.ToString()) is not { } day) continue;
            if (SessionPlanner.WeekOf(program, on, out _) is not { } week) continue;
            var change = program.Changes.FirstOrDefault(c => c.Date == on);
            if (change is { To: null }) continue;
            var date = change?.To ?? on;
            if (date >= from && date <= to) slots.Add(new Slot(on, date, day.TemplateId, day, week));
        }
        return slots;
    }

    /// <summary>The cardio of one kind in a template as steps, as far as the week asks; empty when it has none.</summary>
    public static IReadOnlyList<PlannedWorkoutStep> Steps(
        WorkoutTemplate template, Slot slot, IReadOnlyDictionary<ExerciseId, CardioDiscipline?> disciplines, CardioDiscipline discipline, HeartRateZones? zones)
    {
        var alone = template.TemplateExercises.Count == 1;
        return [.. template.TemplateExercises.OrderBy(e => e.Order)
            .Where(e => disciplines.GetValueOrDefault(e.ExerciseId) == discipline)
            .SelectMany(e =>
            {
                IReadOnlyList<PlannedSetData> sets = [.. e.Sets.Where(s => s.Type == ExerciseType.Cardio).OrderBy(s => s.Order).Select(Data)];
                return alone ? SessionPlanner.ApplyDay(sets, slot.Day, slot.Week, legs: false) : sets;
            })
            .Where(s => s.Duration > TimeSpan.Zero || s.Distance is not null)
            .Select(s => Step(s, zones))];
    }

    private static PlannedSetData Data(PlannedSet s) => new()
    {
        Type = s.Type,
        Order = s.Order,
        Marker = s.Marker,
        Duration = s.Duration?.Value,
        Distance = s.Distance is { } d ? new PlannedDistanceData { Value = d.Value, Unit = d.Unit } : null,
        Target = s.Target is { } t ? new CardioTargetData { Kind = t.Kind, Value = t.Value } : null,
    };

    private static PlannedWorkoutStep Step(PlannedSetData set, HeartRateZones? zones) => new(
        set.Marker, set.Duration,
        set.Distance is { } d ? d.Unit == PlannedDistanceUnit.Miles ? d.Value * 1.609344m : d.Value : null,
        set.Target is { Kind: CardioTargetKind.Pace } pace ? pace.Value : null,
        set.Target is { Kind: CardioTargetKind.HeartRateZone } zone ? HeartRate(zone.Value, zones) : null);

    /// <summary>
    /// The zone's own edges go along: another app's zone 3 is somewhere else (intervals.icu has seven by default). Zone 1 has no
    /// lower edge, so it starts at half of max, as most zone tables do.
    /// </summary>
    public static PlannedHeartRate HeartRate(int zone, HeartRateZones? zones)
    {
        if (zones?.MaxHr is not { } max) return new PlannedHeartRate(zone);
        int Percent(int bpm) => (int)Math.Round(100d * bpm / max, MidpointRounding.AwayFromZero);
        var low = zone == 1 ? 50 : Percent(zones.UpperBounds[zone - 2]);
        var high = zone == HeartRateZones.ZoneCount ? 100 : Percent(zones.UpperBounds[zone - 1]);
        // Bounds set by hand can go past the max: then only the zone's number says something.
        return low < high && high <= 100 ? new PlannedHeartRate(zone, low, high) : new PlannedHeartRate(zone);
    }
}
