using Bloom.Application.Contracts;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Users;
using Bloom.Domain.Health;
using Bloom.Domain.Routes;
using Bloom.Domain.Users;
using Bloom.Domain.Users.ValueObjects;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.TrainingLoad;

/// <param name="From">First date (inclusive).</param>
/// <param name="To">Last date (inclusive): the client's today, or earlier.</param>
public sealed record GetTrainingLoadInput(DateOnly From, DateOnly To);

/// <param name="Load">Null when Training science is switched off.</param>
public sealed record GetTrainingLoadOutput(TrainingLoadData? Load);

/// <param name="Days">Every day from From to To.</param>
/// <param name="FitnessDays">Time constant of fitness.</param>
/// <param name="FatigueDays">Time constant of fatigue.</param>
/// <param name="MinutesPerSet">How long one strength set counts for.</param>
/// <param name="Building">Less than four weeks since the first session with a load: there is no form yet.</param>
/// <param name="DataDays">Days since the first session with a load, up to To.</param>
/// <param name="Ramp">How much fitness changed over the last 7 days; null while building.</param>
/// <param name="TrimpMethod">Banister, Edwards, or null when neither can be computed (no zones) or Cardio is switched off.</param>
/// <param name="HeartRateSessions">Sessions in the period with a heart rate recording.</param>
public sealed record TrainingLoadData(
    IReadOnlyList<TrainingLoadDay> Days, int FitnessDays, int FatigueDays, double MinutesPerSet,
    bool Building, int DataDays, double? Ramp, LoadCoverage Coverage, string? TrimpMethod, int HeartRateSessions);

/// <param name="Load">Session-RPE load; 0 on a rest day, null when the day's sessions have none.</param>
/// <param name="Fitness">Null before the first session with a load.</param>
/// <param name="Form">Fitness − fatigue; null in the first four weeks.</param>
/// <param name="Missing">Sessions that day without a load.</param>
/// <param name="Trimp">Null without a heart rate recording.</param>
public sealed record TrainingLoadDay(DateOnly Date, double? Load, double? Fitness, double? Fatigue, double? Form, int Missing, double? Trimp);

/// <summary>How much of the period's training the load covers.</summary>
/// <param name="NotRated">Sessions without a session RPE.</param>
/// <param name="NoLength">Rated sessions with cardio whose time isn't known.</param>
/// <param name="EstimatedLength">Counted sessions whose length was (partly) estimated from their sets.</param>
public sealed record LoadCoverage(int Sessions, int NotRated, int NoLength, int EstimatedLength);

/// <summary>
/// Fitness, fatigue and form (#87): exponentially weighted averages of the daily session-RPE load, plus TRIMP for the
/// cardio with a heart rate. Worked out when asked, on the person's own days; nothing is stored. A day whose sessions have no load is missing, not
/// a rest day: the averages stay where they were.
/// </summary>
public class GetTrainingLoad(IUnitOfWork uow, ICurrentUser currentUser, ITrainingSessionsQuery sessionsQuery, TrainingLoadOptions options)
    : IUseCase<GetTrainingLoadInput, GetTrainingLoadOutput>
{
    public const int MaxDays = 4000;
    public const int BuildingDays = 28;
    private const int RampDays = 7;

    public async Task<GetTrainingLoadOutput> Execute(GetTrainingLoadInput input, CancellationToken ct = default)
    {
        if (input.To < input.From)
            throw new BloomGeneralException("'to' must be on or after 'from'.");
        if (input.To.DayNumber - input.From.DayNumber > MaxDays || input.To.DayNumber > DateOnly.MaxValue.DayNumber - 1)
            throw new BloomGeneralException($"A range can span at most {MaxDays} days.");
        var found = await uow.Repo<IUserRepository>().ById(currentUser.UserId);
        if (!found.HasValue)
            throw new UserNotFoundException($"User not found | Id: {currentUser.UserId.Value}");
        var user = found.Value;
        if (!user.Preferences.TrainingScienceModule)
            return new GetTrainingLoadOutput(null);

        var efforts = user.Preferences.CardioModule
            // A workout has a route per exercise with a file.
            ? (await uow.Repo<IActivityRouteRepository>().EffortsOf(user.Id, ct)).GroupBy(e => e.WorkoutId)
                .ToDictionary(g => g.Key, g => (IReadOnlyList<RouteEffort>)[.. g])
            : [];
        var zone = LocalDays.ZoneOf(user);
        var before = LocalDays.StartUtc(input.To.AddDays(1), zone);
        var sessions = (await sessionsQuery.Fetch(user.Id.Value, before, ct)).Select(s => Rate(s, efforts.GetValueOrDefault(s.WorkoutId) ?? [], zone)).ToList();

        var days = Averages(sessions, input.To, out var dataDays);
        var trimp = await TrimpFor(user, input.To, ct);
        var inPeriod = sessions.Where(s => s.Date >= input.From).ToList();
        var measured = inPeriod.Where(s => s.Efforts.Any(e => e.AvgHr is not null)).ToList();
        var trimpByDay = trimp is null
            ? []
            : measured.Select(s => (s.Date, Trimp: Sum(s.Efforts.Select(trimp.Of)))).Where(t => t.Trimp is not null)
                .GroupBy(t => t.Date).ToDictionary(g => g.Key, g => g.Sum(t => t.Trimp!.Value));

        var building = dataDays < BuildingDays;
        double? ramp = !building && days.TryGetValue(input.To.AddDays(-RampDays), out var week)
            ? Round(days[input.To].Fitness - week.Fitness)
            : null;

        return new GetTrainingLoadOutput(new TrainingLoadData(
            [.. Enumerable.Range(0, input.To.DayNumber - input.From.DayNumber + 1).Select(i => Day(input.From.AddDays(i)))],
            options.FitnessDays, options.FatigueDays, options.MinutesPerSet, building, dataDays, ramp,
            new LoadCoverage(inPeriod.Count, inPeriod.Count(s => s.Gap == Gap.NotRated), inPeriod.Count(s => s.Gap == Gap.NoLength),
                inPeriod.Count(s => s.Load is not null && s.Estimated)),
            trimp?.Method, measured.Count));

        TrainingLoadDay Day(DateOnly date)
        {
            var today = inPeriod.Where(s => s.Date == date).ToList();
            var known = today.Where(s => s.Load is not null).ToList();
            double? load = known.Count > 0 || today.Count == 0 ? Round(known.Sum(s => s.Load!.Value)) : null;
            TrainingLoadDay day = new(date, load, null, null, null, today.Count - known.Count, trimpByDay.TryGetValue(date, out var t) ? Round(t) : null);
            return !days.TryGetValue(date, out var a) ? day : day with
            {
                Fitness = Round(a.Fitness),
                Fatigue = Round(a.Fatigue),
                Form = a.Settled ? Round(a.Fitness - a.Fatigue) : null,
            };
        }
    }

    private enum Gap { None, NotRated, NoLength }

    private sealed record Session(DateOnly Date, double? Load, Gap Gap, bool Estimated, IReadOnlyList<RouteEffort> Efforts);

    /// <summary>The sum of the known values; null when none is known.</summary>
    private static double? Sum(IEnumerable<double?> values)
    {
        var known = values.OfType<double>().ToList();
        return known.Count == 0 ? null : known.Sum();
    }

    private Session Rate(TrainingSessionData s, IReadOnlyList<RouteEffort> efforts, TimeZoneInfo zone)
    {
        var date = LocalDays.Of(s.LoggedAt, zone);
        var cardio = s.CardioMinutes;
        // A strength session's recorded length covers all of it, its cardio included.
        var length = s.StrengthSets > 0 ? s.Length?.TotalMinutes : null;
        if (s.UntimedCardioSets > 0 && length is null)
        {
            // The activity's own clock stands in for a time that wasn't filled in.
            if (Sum(efforts.Select(e => e.MovingSeconds ?? e.ElapsedSeconds)) is { } seconds) cardio = Math.Max(cardio, seconds / 60);
            else return new Session(date, null, s.SessionRpe is null ? Gap.NotRated : Gap.NoLength, false, efforts);
        }
        var minutes = length is { } l ? Math.Max(cardio, l) : cardio + s.StrengthSets * options.MinutesPerSet;
        if (s.SessionRpe is not { } rpe) return new Session(date, null, Gap.NotRated, false, efforts);
        if (minutes <= 0) return new Session(date, null, Gap.NoLength, false, efforts);
        return new Session(date, TrainingLoadMath.SessionRpeLoad(rpe, minutes), Gap.None, s.StrengthSets > 0 && length is null, efforts);
    }

    private sealed record Average(double Fitness, double Fatigue, bool Settled);

    /// <summary>Both averages for every day from the first session with a load, over the days there are (<see cref="TrainingLoadMath.FromStart"/>).</summary>
    private Dictionary<DateOnly, Average> Averages(List<Session> sessions, DateOnly to, out int dataDays)
    {
        var averages = new Dictionary<DateOnly, Average>();
        dataDays = 0;
        var loaded = sessions.Where(s => s.Load is not null).ToList();
        if (loaded.Count == 0) return averages;

        var trained = sessions.Select(s => s.Date).ToHashSet();
        var loads = loaded.GroupBy(s => s.Date).ToDictionary(g => g.Key, g => g.Sum(s => s.Load!.Value));
        var (fitness, fatigue) = (0d, 0d);
        var updates = 0;
        for (var date = loads.Keys.Min(); date <= to; date = date.AddDays(1))
        {
            dataDays++;
            if (loads.TryGetValue(date, out var load) || !trained.Contains(date))
            {
                fitness = TrainingLoadMath.Ewma(fitness, load, options.FitnessDays);
                fatigue = TrainingLoadMath.Ewma(fatigue, load, options.FatigueDays);
                updates++;
            }
            averages[date] = new Average(TrainingLoadMath.FromStart(fitness, updates, options.FitnessDays),
                TrainingLoadMath.FromStart(fatigue, updates, options.FatigueDays), dataDays >= BuildingDays);
        }
        return averages;
    }

    private sealed record Trimp(string Method, Func<RouteEffort, double?> Of);

    /// <summary>
    /// One method for every session, as their scales differ: Banister's when max and resting heart rate and sex are known,
    /// else Edwards' on the user's zones.
    /// </summary>
    private async Task<Trimp?> TrimpFor(User user, DateOnly to, CancellationToken ct)
    {
        if (!user.Preferences.CardioModule) return null;
        var zones = await AutomaticZones.InUse(uow, user, to, ct);
        if (zones.MaxHr is { } max && user.Sex is { } sex && await RestingHr(user, zones, to, ct) is { } rest && rest < max)
            return new Trimp("Banister", e => e is { MovingSeconds: { } s, AvgHr: { } hr }
                ? TrainingLoadMath.BanisterTrimp(s / 60, hr, e.ZoneTimes is { IsEmpty: false } z && z.Fingerprint == zones.Fingerprint ? z.Seconds : null,
                    zones.UpperBounds, rest, max, sex)
                : null);
        return new Trimp("Edwards", e => e.ZoneTimes is { IsEmpty: false } z ? TrainingLoadMath.EdwardsTrimp(z.Seconds) : null);
    }

    /// <summary>The user's own figure, else the median of what their devices measured lately.</summary>
    private async Task<int?> RestingHr(User user, HeartRateZones zones, DateOnly to, CancellationToken ct)
    {
        if (zones.RestingHr is not null || !user.Preferences.HealthDataModule) return zones.RestingHr;
        var from = DateOnly.FromDayNumber(Math.Max(0, to.DayNumber - AutomaticZones.RestingWindowDays));
        var readings = (await uow.Repo<IHeartMetricsRepository>().ForUser(user.Id, from, to, ct))
            .Where(h => h.RestingHr is > 0).Select(h => h.RestingHr!.Value).Order().ToList();
        return readings.Count == 0 ? null : readings[readings.Count / 2];
    }

    private static double Round(double v) => Math.Round(v, 1, MidpointRounding.AwayFromZero);
}
