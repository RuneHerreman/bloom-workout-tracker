using System.Globalization;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.SickDays;
using Bloom.Domain.Health;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Health;

/// <param name="Date">The client's date: readiness that morning.</param>
public sealed record GetReadinessInput(DateOnly Date);

/// <param name="Readiness">Null when Training science, Health data or the Readiness card is switched off.</param>
/// <param name="UnusualNights">
/// Null unless the last two nights were unusual, and when Unusual nights or Health data are switched off (#324).
/// </param>
/// <param name="AskAboutSickDays">
/// The first of these unusual nights when it's time to ask whether they were sick days (#395); null when not: the prompt is
/// off, those days are marked already, or these nights were asked about before.
/// </param>
public sealed record GetReadinessOutput(ReadinessData? Readiness, UnusualNightsData? UnusualNights, DateOnly? AskAboutSickDays = null);

/// <param name="Signals">RestingHr, RespiratoryRate and/or SkinTemperature: higher than usual on those nights.</param>
public sealed record UnusualNightsData(IReadOnlyList<string> Signals);

/// <param name="State">NoData, Building (the baseline), Normal, Reduced or Low: the signals taken together against your own normal (<see cref="ReadinessMath.Combined"/>).</param>
/// <param name="Baseline">NoData, Building, Provisional or Stable: the least settled baseline that counts.</param>
/// <param name="Reasons">Why, in words: what's off, or that nothing is.</param>
/// <param name="Variation">
/// How much HRV swings from day to day against your own normal (#253). A reason of its own: it doesn't count towards
/// <paramref name="State"/>. Null without 14 days of HRV.
/// </param>
public sealed record ReadinessData(
    DateOnly Date, string State, string Baseline, IReadOnlyList<string> Reasons, IReadOnlyList<ReadinessSignalData> Signals,
    ReadinessVariationData? Variation);

/// <param name="State">Below, Within or Above the usual swing of the last 60 days.</param>
/// <param name="Cv">The coefficient of variation of lnRMSSD over the last 7 days, in percent.</param>
/// <param name="Usual">The same over the last 60 days, on average.</param>
/// <param name="Reason">In words; only worth showing when <paramref name="State"/> is Above.</param>
public sealed record ReadinessVariationData(string State, double Cv, double Usual, string Reason);

/// <summary>One signal: your last 7 days against your own normal range.</summary>
/// <param name="Signal">Hrv, RestingHr or Sleep.</param>
/// <param name="Source">Where its readings come from; null without data. Every source has its own baseline.</param>
/// <param name="State">Below, Within or Above normal; null while the baseline is building.</param>
/// <param name="Baseline">NoData, Building, Provisional (14 days) or Stable (30 days).</param>
/// <param name="Days">Days with a reading in the last 60.</param>
/// <param name="Latest">The reading of the date itself (sleep: last night); null when there is none yet.</param>
/// <param name="WeekMean">The last 7 days, as Latest: ms (HRV), bpm or minutes. One unusual day on its own is left out.</param>
/// <param name="Low">Bottom of the normal range.</param>
/// <param name="High">Top of the normal range.</param>
/// <param name="Note">"Now from Oura, so its baseline started over", when the source changed.</param>
public sealed record ReadinessSignalData(
    string Signal, string? Source, string? State, string Baseline, int Days,
    double? Latest, double? WeekMean, double? Low, double? High, string Reason, string? Note);

/// <summary>
/// How recovered you look (#88): HRV, resting heart rate and sleep against your own baseline, as states with the reasons
/// behind them instead of a score. Worked out when asked; nothing is stored.
/// </summary>
public class GetReadiness(IUnitOfWork uow, ICurrentUser currentUser, ReadinessOptions options) : IUseCase<GetReadinessInput, GetReadinessOutput>
{
    private const int SleepBaselineDays = 30;

    public async Task<GetReadinessOutput> Execute(GetReadinessInput input, CancellationToken ct = default)
    {
        if (input.Date < DateOnly.MinValue.AddDays(ReadinessMath.WindowDays + UnusualNights.NightsInARow))
            throw new InvalidHealthRecordException("That date is too early.");
        var found = await uow.Repo<IUserRepository>().ById(currentUser.UserId);
        if (!found.HasValue)
            throw new UserNotFoundException($"User not found | Id: {currentUser.UserId.Value}");
        var user = found.Value;
        var p = user.Preferences;
        var sick = await SickDaySet.Of(uow, user, ct);
        var readiness = p is { TrainingScienceModule: true, HealthDataModule: true, ReadinessCard: true }
            ? await For(uow, currentUser.UserId, input.Date, options, sick, ct)
            : null;
        var high = p is { HealthDataModule: true, UnusualNights: true } ? await Unusual(input.Date, sick, ct) : [];
        return high.Count == 0
            ? new GetReadinessOutput(readiness, null)
            : new GetReadinessOutput(readiness, new UnusualNightsData([.. high.Select(s => s.ToString())]),
                p is { SickDaysModule: true, AskAboutSickDays: true } ? await AskAboutSickDays(user, input.Date, sick, ct) : null);
    }

    /// <summary>How far back a run of unusual nights is followed; a longer one is asked about again.</summary>
    private const int LongestRun = 28;

    /// <summary>The first night of this run of unusual nights, unless it was asked about before or is (partly) marked as sick.</summary>
    private async Task<DateOnly?> AskAboutSickDays(User user, DateOnly date, SickDaySet sick, CancellationToken ct)
    {
        // Before today's night is in, the run can end yesterday.
        var last = (await Unusual(date.AddDays(-1), sick, ct)).Count > 0 ? date.AddDays(-1) : date;
        while (last > date.AddDays(-LongestRun) && (await Unusual(last.AddDays(-1), sick, ct)).Count > 0) last = last.AddDays(-1);
        var first = last.AddDays(1 - UnusualNights.NightsInARow);
        return user.SickQuestionAnsweredOn >= first || sick.Touches(first, date) ? null : first;
    }

    private async Task<IReadOnlyList<NightSignal>> Unusual(DateOnly date, SickDaySet sick, CancellationToken ct)
    {
        var from = date.AddDays(-(UnusualNights.BaselineNights + UnusualNights.NightsInARow));
        var heart = await uow.Repo<IHeartMetricsRepository>().ForUser(currentUser.UserId, from, date, ct);
        var signals = new Dictionary<NightSignal, List<Reading>>();
        void Add(NightSignal signal, Func<HeartMetrics, double?> value)
        {
            var bySource = BySource(heart, value);
            if (Preferred(bySource, date) is { } source) signals[signal] = bySource[source];
        }
        Add(NightSignal.RestingHr, h => h.RestingHr);
        Add(NightSignal.RespiratoryRate, h => (double?)h.RespiratoryRate);
        Add(NightSignal.SkinTemperature, h => (double?)h.SkinTempDeltaC);

        // Before today's night is in, the two nights up to yesterday.
        var last = signals.Values.Any(r => r.Any(x => x.Date == date)) ? date : date.AddDays(-1);
        // Sick nights aren't what's usual (#395); the two being judged always count.
        foreach (var readings in signals.Values) readings.RemoveAll(r => r.Date <= last.AddDays(-UnusualNights.NightsInARow) && sick.Contains(r.Date));
        return UnusualNights.Find(signals, last);
    }

    /// <summary>Readiness from the measurements, whatever is switched on: the caller checks that.</summary>
    internal static async Task<ReadinessData> For(IUnitOfWork uow, UserId userId, DateOnly date, ReadinessOptions options, SickDaySet sick, CancellationToken ct)
    {
        var from = date.AddDays(1 - ReadinessMath.WindowDays);
        var heart = await uow.Repo<IHeartMetricsRepository>().ForUser(userId, from, date, ct);
        var sleep = await uow.Repo<ISleepSessionRepository>().ForUser(userId, from, date, ct);
        return From(heart, sleep, date, options, sick);
    }

    /// <summary>Readiness on a day from the measurements of the 60 days up to it. Pure, so insights can ask it of every day (#254).</summary>
    /// <param name="sick">Left out of what's normal (#395). The week being judged keeps them: it's about how they are now.</param>
    internal static ReadinessData From(IReadOnlyList<HeartMetrics> heart, IReadOnlyList<SleepSession> sleep, DateOnly date, ReadinessOptions options, SickDaySet sick)
    {
        if (sick.Any)
        {
            heart = [.. heart.Where(h => !OutOfBaseline(h.Date, date, sick))];
            sleep = [.. sleep.Where(s => !OutOfBaseline(s.Date, date, sick))];
        }
        (ReadinessSignalData Data, double? Worse)[] signals =
        [
            Assess(Hrv, BySource(heart, h => h.HrvRmssdMs is { } v ? Math.Log((double)v) : null), date, options),
            Assess(RestingHr, BySource(heart, h => h.RestingHr), date, options),
            Assess(Sleep, sleep.GroupBy(s => s.Source).ToDictionary(g => g.Key,
                g => g.GroupBy(s => s.Date).Select(d => new Reading(d.Key, d.Sum(s => s.AsleepMin))).ToList()), date, options),
        ];
        return Combine(date, signals) with { Variation = HrvVariation(BySource(heart, h => h.HrvRmssdMs is { } v ? Math.Log((double)v) : null), date, options, sick) };
    }

    /// <summary>A sick day from before the week being judged.</summary>
    internal static bool OutOfBaseline(DateOnly day, DateOnly judged, SickDaySet sick) => day <= judged.AddDays(-ReadinessMath.WeekDays) && sick.Contains(day);

    private static ReadinessVariationData? HrvVariation(Dictionary<HealthDataSource, List<Reading>> bySource, DateOnly date, ReadinessOptions options, SickDaySet sick)
    {
        if (Preferred(bySource, date) is not { } source) return null;
        var a = ReadinessMath.AssessVariation(bySource[source], date, options, sick.Any ? sick.Contains : null);
        if (a is not { State: { } state, Week: { } cv, Mean: { } usual }) return null;
        var reason = state == SignalState.Above
            ? $"HRV is more up and down than usual: {One(cv)}% day to day over the last {ReadinessMath.WeekDays} days, normally about {One(usual)}%."
            : $"HRV swings about as much as usual from day to day: {One(cv)}% over the last {ReadinessMath.WeekDays} days.";
        return new ReadinessVariationData(state.ToString(), Math.Round(cv, 1), Math.Round(usual, 1), reason);
    }

    /// <param name="Worse">The side of normal that speaks against training hard.</param>
    /// <param name="Show">From the unit it is computed in to the one it is shown in.</param>
    private sealed record SignalKind(
        string Key, string Name, SignalState Worse, int BaselineDays, Func<double, double> Show, Func<double, string> Format, Func<double, double, string> Difference);

    private static readonly SignalKind Hrv = new("Hrv", "HRV", SignalState.Below, ReadinessMath.WindowDays, Math.Exp,
        v => $"{Whole(v)} ms", (v, mean) => $"{Whole(Math.Abs(v / mean - 1) * 100)}%");
    private static readonly SignalKind RestingHr = new("RestingHr", "Resting heart rate", SignalState.Above, ReadinessMath.WindowDays, v => v,
        v => $"{One(v)} bpm", (v, mean) => $"{One(Math.Abs(v - mean))} bpm");
    private static readonly SignalKind Sleep = new("Sleep", "Sleep", SignalState.Below, SleepBaselineDays, v => v,
        Hours, (v, mean) => Hours(Math.Abs(v - mean)));

    private static readonly SignalKind[] Kinds = [Hrv, RestingHr, Sleep];

    /// <returns>The signal, and how many SDs it is towards its worse side (negative: the better one).</returns>
    private static (ReadinessSignalData Data, double? Worse) Assess(SignalKind kind, Dictionary<HealthDataSource, List<Reading>> bySource, DateOnly date, ReadinessOptions options)
    {
        if (Preferred(bySource, date) is not { } source)
            return (new ReadinessSignalData(kind.Key, null, null, nameof(BaselineState.NoData), 0, null, null, null, null, $"No {Lower(kind.Name)} data.", null), null);

        var readings = bySource[source];
        var a = ReadinessMath.Assess(readings, date, options, kind.BaselineDays);
        double? Show(double? v) => v is { } x ? Math.Round(kind.Show(x), 1) : null;
        double? latest = readings.Any(r => r.Date == date) ? readings.First(r => r.Date == date).Value : null;

        var first = readings.Min(r => r.Date);
        var switched = a.Baseline is not BaselineState.Stable && bySource.Any(s => s.Key != source && s.Value.Any(r => r.Date < first));
        return (new ReadinessSignalData(kind.Key, source.ToString(), a.State?.ToString(), a.Baseline.ToString(), a.Days,
            Show(latest), Show(a.Week), Show(a.Low), Show(a.High), Reason(kind, a, latest),
            switched ? $"{kind.Name} now comes from {source}, so its baseline started over." : null), kind.Worse == SignalState.Below ? -a.Z : a.Z);
    }

    /// <summary>
    /// The source to judge by: the preferred one that reported often enough this week to say something, so one stray
    /// reading doesn't take over. Without any, the one with the most readings.
    /// </summary>
    internal static HealthDataSource? Preferred(Dictionary<HealthDataSource, List<Reading>> bySource, DateOnly date)
    {
        if (bySource.Count == 0) return null;
        var week = date.AddDays(1 - ReadinessMath.WeekDays);
        var active = bySource.Where(s => s.Value.Count(r => r.Date >= week) >= ReadinessMath.MinWeekReadings).ToList();
        return active.Count > 0
            ? active.MinBy(s => HealthSourcePriority.Rank(s.Key)).Key
            : bySource.OrderByDescending(s => s.Value.Count).ThenBy(s => HealthSourcePriority.Rank(s.Key)).First().Key;
    }

    /// <summary>Each source's readings on their own, one per day (the most recently updated).</summary>
    internal static Dictionary<HealthDataSource, List<Reading>> BySource(IEnumerable<HeartMetrics> records, Func<HeartMetrics, double?> value) =>
        records.Where(r => value(r) is not null).GroupBy(r => r.Source).ToDictionary(g => g.Key,
            g => HealthSourcePriority.PreferredPerDay(g).Select(r => new Reading(r.Date, value(r)!.Value)).ToList());

    private static string Reason(SignalKind kind, SignalAssessment a, double? latest)
    {
        if (a.Baseline == BaselineState.Building)
            return $"{kind.Name}: your baseline is still being built ({a.Days} of {ReadinessMath.ProvisionalDays} days).";
        if (a is not { State: { } state, Week: { } week, Mean: { } mean, Low: { } low, High: { } high })
            return $"{kind.Name}: not enough readings in the last {ReadinessMath.WeekDays} days.";

        var (shownWeek, shownMean) = (kind.Show(week), kind.Show(mean));
        var range = $"normal {kind.Format(kind.Show(low))} to {kind.Format(kind.Show(high))}";
        var lastNight = kind == Sleep && latest is { } l ? $" Last night: {Hours(l)}." : "";
        return state == SignalState.Within
            ? $"{kind.Name} is normal: {kind.Format(shownWeek)} over the last {ReadinessMath.WeekDays} days ({range}).{lastNight}"
            : $"{kind.Name} is {kind.Difference(shownWeek, shownMean)} {(state == SignalState.Below ? "below" : "above")} your normal: "
              + $"{kind.Format(shownWeek)} over the last {ReadinessMath.WeekDays} days ({range}).{lastNight}";
    }

    private static ReadinessData Combine(DateOnly date, IReadOnlyList<(ReadinessSignalData Data, double? Worse)> assessed)
    {
        var signals = assessed.Select(a => a.Data).ToList();
        var judged = signals.Where(s => s.State is not null).ToList();
        if (judged.Count == 0)
        {
            var any = signals.Where(s => s.Source is not null).ToList();
            var building = any.Any(s => s.Baseline == nameof(BaselineState.Building));
            return any.Count == 0
                ? new ReadinessData(date, nameof(BaselineState.NoData), nameof(BaselineState.NoData), ["No HRV, resting heart rate or sleep data in the last 60 days."], signals, null)
                : new ReadinessData(date, building ? nameof(BaselineState.Building) : nameof(BaselineState.NoData),
                    building ? nameof(BaselineState.Building) : nameof(BaselineState.NoData), [.. any.Select(s => s.Reason)], signals, null);
        }

        var off = judged.Where(s => s.State == Kinds.Single(k => k.Key == s.Signal).Worse.ToString()).ToList();
        var score = ReadinessMath.Combined([.. assessed.Select(a => a.Worse).OfType<double>()]);
        // One signal alone never makes it low, however far off: it can be the device, or one long flight.
        var state = score >= ReadinessMath.LowFrom && off.Count >= 2 ? "Low" : score >= ReadinessMath.ReducedFrom ? "Reduced" : "Normal";
        var baseline = judged.Any(s => s.Baseline == nameof(BaselineState.Provisional)) ? BaselineState.Provisional : BaselineState.Stable;
        IReadOnlyList<string> reasons = off.Count > 0 ? [.. off.Select(s => s.Reason)]
            : state == "Normal" ? [.. judged.Select(s => s.Reason)]
            : ["Nothing is far off on its own, but together your signals are on the low side.", .. judged.Select(s => s.Reason)];
        return new ReadinessData(date, state, baseline.ToString(), reasons, signals, null);
    }

    private static string Lower(string name) => name == Hrv.Name ? name : name.ToLowerInvariant();
    private static string Whole(double v) => Math.Round(v, MidpointRounding.AwayFromZero).ToString("0", CultureInfo.InvariantCulture);
    private static string One(double v) => v.ToString("0.#", CultureInfo.InvariantCulture);

    private static string Hours(double minutes)
    {
        var m = (int)Math.Round(minutes, MidpointRounding.AwayFromZero);
        return m < 60 ? $"{m} min" : $"{m / 60} h {m % 60:00} min";
    }
}
