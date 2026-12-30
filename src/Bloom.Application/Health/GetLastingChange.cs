using Bloom.Application.Contracts.Ports;
using Bloom.Application.SickDays;
using Bloom.Domain.Health;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Health;

/// <summary>What a lasting change is looked for in. Not weight: that has a trend of its own.</summary>
public enum LastingChangeMetric
{
    RestingHr,
    Hrv,
    Sleep,
    RespiratoryRate,
    Steps,
}

/// <param name="From">First date of the graph (inclusive).</param>
/// <param name="To">Last date of the graph (inclusive).</param>
public sealed record GetLastingChangeInput(LastingChangeMetric Metric, DateOnly From, DateOnly To);

/// <param name="Change">Null without one, with too little data, and with Lasting changes or Health data switched off.</param>
public sealed record GetLastingChangeOutput(LastingChangeData? Change);

/// <param name="Since">The first day on the new level.</param>
/// <param name="Before">The average of up to 60 days before, in the metric's own unit (bpm, ms, minutes, breaths a minute, steps).</param>
/// <param name="After">The average since, over up to 60 days.</param>
public sealed record LastingChangeData(DateOnly Since, double Before, double After);

/// <summary>
/// The latest day in a period on which a health metric moved to another level and stayed there (#397). Every source is
/// judged on its own, so a new watch is never a change, and sick days are left out. Worked out when asked; nothing is stored.
/// </summary>
public class GetLastingChange(IUnitOfWork uow, ICurrentUser currentUser, TimeProvider time) : IUseCase<GetLastingChangeInput, GetLastingChangeOutput>
{
    private readonly record struct Record(DateOnly Date, HealthDataSource Source, double Value);

    public async Task<GetLastingChangeOutput> Execute(GetLastingChangeInput input, CancellationToken ct = default)
    {
        if (input.To < input.From)
            throw new InvalidHealthRecordException("'to' must be on or after 'from'.");
        if (input.To.DayNumber - input.From.DayNumber > GetHealthData.MaxDays)
            throw new InvalidHealthRecordException($"A range can span at most {GetHealthData.MaxDays} days.");
        if (input.From.Year < 2000 || input.To.Year > 9000)
            throw new InvalidHealthRecordException("Those dates are out of range.");
        var found = await uow.Repo<IUserRepository>().ById(currentUser.UserId);
        if (!found.HasValue) throw new UserNotFoundException($"User not found | Id: {currentUser.UserId.Value}");
        var user = found.Value;
        if (user.Preferences is not { HealthDataModule: true, LastingChanges: true }) return new GetLastingChangeOutput(null);

        // What lies just outside the graph decides whether a day inside it is the clearest one.
        const int margin = LastingChanges.ApartDays + LastingChanges.WindowDays;
        var records = await Load(input.Metric, input.From.AddDays(-margin), input.To.AddDays(margin), ct);
        // Today's steps are still being counted.
        var today = LocalDays.Of(time.GetUtcNow().UtcDateTime, LocalDays.ZoneOf(user));
        var sick = await SickDaySet.Of(uow, user, ct);
        records = [.. records.Where(r => (input.Metric != LastingChangeMetric.Steps || r.Date < today) && !sick.Contains(r.Date))];

        // The source the graph shows on a day.
        var shown = records.GroupBy(r => r.Date).ToDictionary(g => g.Key, g => g.MinBy(r => HealthSourcePriority.Rank(r.Source)).Source);
        var latest = records.GroupBy(r => r.Source)
            .SelectMany(g => Shifts(input, [.. g.OrderBy(r => r.Date)]).Where(s => shown[s.Since] == g.Key).Select(s => (Shift: s, Records: g)))
            .OrderByDescending(x => x.Shift.Since)
            .FirstOrDefault();
        if (latest.Records is null) return new GetLastingChangeOutput(null);

        var (shift, source) = latest;
        double Average(Func<DateOnly, bool> on) => Math.Round(source.Where(r => on(r.Date)).Average(r => r.Value), 1);
        return new GetLastingChangeOutput(new LastingChangeData(shift.Since,
            Average(d => d >= shift.Before && d < shift.Since), Average(d => d >= shift.Since && d <= shift.Until)));
    }

    private static IEnumerable<LevelShift> Shifts(GetLastingChangeInput input, List<Record> records)
    {
        // HRV differs by a share of itself, so it is compared in ln, like everywhere else.
        var ln = input.Metric == LastingChangeMetric.Hrv;
        return LastingChanges.Find([.. records.Select(r => new Reading(r.Date, ln ? Math.Log(r.Value) : r.Value))], Smallest(input.Metric), input.From.AddDays(-LastingChanges.ApartDays))
            .Where(s => s.Since >= input.From && s.Since <= input.To);
    }

    /// <summary>The smallest difference worth a mark: our own choice, about what a device can't be trusted on.</summary>
    private static double Smallest(LastingChangeMetric metric) => metric switch
    {
        LastingChangeMetric.RestingHr => 2,
        LastingChangeMetric.Hrv => 0.1,
        LastingChangeMetric.Sleep => 20,
        LastingChangeMetric.RespiratoryRate => 0.5,
        _ => 500,
    };

    private async Task<List<Record>> Load(LastingChangeMetric metric, DateOnly from, DateOnly to, CancellationToken ct)
    {
        var id = currentUser.UserId;
        switch (metric)
        {
            case LastingChangeMetric.Sleep:
                var nights = await uow.Repo<ISleepSessionRepository>().ForUser(id, from, to, ct);
                return [.. nights.GroupBy(s => (s.Date, s.Source)).Select(g => new Record(g.Key.Date, g.Key.Source, g.Sum(s => s.AsleepMin)))];
            case LastingChangeMetric.Steps:
                return PerDay(await uow.Repo<IDailyActivityRepository>().ForUser(id, from, to, ct), a => a.Steps);
            default:
                return PerDay(await uow.Repo<IHeartMetricsRepository>().ForUser(id, from, to, ct), h => metric switch
                {
                    LastingChangeMetric.RestingHr => h.RestingHr,
                    LastingChangeMetric.Hrv => h.HrvRmssdMs is > 0 ? (double)h.HrvRmssdMs : null,
                    _ => (double?)h.RespiratoryRate,
                });
        }
    }

    /// <summary>One value per source and day: the most recently updated.</summary>
    private static List<Record> PerDay<T>(IEnumerable<T> records, Func<T, double?> value) where T : IHealthRecord =>
        [.. records.Where(r => value(r) is not null).GroupBy(r => (r.Date, r.Source))
            .Select(g => new Record(g.Key.Date, g.Key.Source, value(g.MaxBy(r => r.UpdatedAt)!)!.Value))];
}
