using Bloom.Application.Contracts;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Health;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Health;

/// <param name="From">First date (inclusive).</param>
/// <param name="To">Last date (inclusive).</param>
public sealed record GetActiveMinutesInput(DateOnly From, DateOnly To);

/// <param name="Active">Moderate and vigorous minutes together.</param>
/// <param name="Vigorous">The vigorous part; null when the source doesn't split them.</param>
/// <param name="Light">Light movement, not in <paramref name="Active"/>; null when the source doesn't say.</param>
/// <param name="Guideline">Minutes towards the WHO's 150 to 300 a week: a vigorous minute counts as two.</param>
public sealed record ActiveMinutesDayData(DateOnly Date, string Source, int Active, int? Vigorous, int? Light, int Guideline);

/// <summary>How long the logs of one day took, as training and as everyday activity.</summary>
public sealed record LoggedMinutesData(DateOnly Date, int Training, int Everyday);

/// <param name="Days">Days a source has minutes for, oldest first.</param>
/// <param name="Logged">Days with a log whose length is known, oldest first.</param>
public sealed record GetActiveMinutesOutput(IReadOnlyList<ActiveMinutesDayData> Days, IReadOnlyList<LoggedMinutesData> Logged);

/// <summary>
/// How much someone moved per day (#394), from the source <see cref="HealthSourcePriority"/> prefers among those with
/// minutes for that day, next to what they logged themselves. The two overlap: a watch also counts the workout.
/// </summary>
public class GetActiveMinutes(IUnitOfWork uow, ICurrentUser currentUser, IEnergyWorkoutsQuery workoutsQuery)
    : IUseCase<GetActiveMinutesInput, GetActiveMinutesOutput>
{
    public async Task<GetActiveMinutesOutput> Execute(GetActiveMinutesInput input, CancellationToken ct = default)
    {
        if (input.To < input.From)
            throw new InvalidHealthRecordException("'to' must be on or after 'from'.");
        if (input.To.DayNumber - input.From.DayNumber > GetHealthData.MaxDays)
            throw new InvalidHealthRecordException($"A range can span at most {GetHealthData.MaxDays} days.");
        var user = await uow.Repo<IUserRepository>().ById(currentUser.UserId);
        if (!user.HasValue) throw new UserNotFoundException($"User not found | Id: {currentUser.UserId.Value}");

        var activity = await uow.Repo<IDailyActivityRepository>().ForUser(currentUser.UserId, input.From, input.To, ct);
        var days = HealthSourcePriority.PreferredPerDay(activity.Where(a => a.ActiveMinutes is not null))
            .Select(a => new ActiveMinutesDayData(a.Date, a.Source.ToString(), a.ActiveMinutes!.Value, a.VigorousMinutes, a.LightMinutes, a.GuidelineMinutes!.Value))
            .ToList();

        var zone = LocalDays.ZoneOf(user.Value);
        async Task<ILookup<DateOnly, double>> Lengths(WorkoutKinds kinds) =>
            (await workoutsQuery.Fetch(currentUser.UserId.Value, kinds, LocalDays.StartUtc(input.From, zone), LocalDays.StartUtc(input.To.AddDays(1), zone), ct))
                .Select(w => (Day: LocalDays.Of(w.LoggedAt, zone), Minutes: Minutes(w)))
                .Where(w => w.Minutes > 0)
                .ToLookup(w => w.Day, w => w.Minutes);
        var training = await Lengths(WorkoutKinds.Workout);
        var everyday = user.Value.Preferences.EverydayActivityModule ? await Lengths(WorkoutKinds.Everyday) : Enumerable.Empty<double>().ToLookup(_ => default(DateOnly));

        var logged = training.Concat(everyday).Select(g => g.Key).Distinct().Order()
            .Select(d => new LoggedMinutesData(d, (int)Math.Round(training[d].Sum()), (int)Math.Round(everyday[d].Sum())))
            .ToList();
        return new GetActiveMinutesOutput(days, logged);
    }

    /// <summary>
    /// How long a session took: cardio its own time, one with lifting the session's length. 0 when nobody recorded it; the
    /// sets alone don't say.
    /// </summary>
    private static double Minutes(EnergyWorkoutData w)
    {
        var cardio = w.Cardio.Sum(c => c.Seconds ?? 0) / 60;
        var session = w.Length?.TotalMinutes ?? w.RecordedSeconds / 60.0 ?? 0;
        return w.StrengthSets == 0 && cardio > 0 ? cardio : Math.Max(session, cardio);
    }
}
