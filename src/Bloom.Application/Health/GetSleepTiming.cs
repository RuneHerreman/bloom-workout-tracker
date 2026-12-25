using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Health;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Health;

/// <param name="Today">The client's date (the local date of the last morning).</param>
public sealed record GetSleepTimingInput(DateOnly Today);

/// <param name="Timing">Null when Sleep timing or Health data are switched off.</param>
public sealed record GetSleepTimingOutput(SleepTimingData? Timing);

public sealed record SleepTimingData(SleepRegularityData Regularity, SocialJetlagData SocialJetlag);

/// <param name="Sri">Sleep Regularity Index (100 perfectly regular, 0 random) over the last 14 nights. Null when there is none (see <paramref name="Gap"/>).</param>
/// <param name="Nights">Nights found in the last 14.</param>
/// <param name="NightsNeeded">How many more nights it takes when there are too few.</param>
/// <param name="Gap">"NeedsNights" or "GapInNights" when there is no SRI.</param>
/// <param name="Mean60">The person's own mean SRI over the last 60 days; null with fewer than 5 values.</param>
/// <param name="Trend">The last 14 days, each over the 14 nights up to it; a value is null where there is none.</param>
public sealed record SleepRegularityData(double? Sri, int Nights, int NightsNeeded, string? Gap, double? Mean60, IReadOnlyList<SleepRegularityPoint> Trend);

public sealed record SleepRegularityPoint(DateOnly Date, double? Value);

/// <param name="Minutes">Between mid-sleep on free days (Saturday and Sunday mornings) and on workdays, over the last 4 weeks. Null with too few nights of either.</param>
/// <param name="WorkdayMid">Mid-sleep on workdays, in minutes after local midnight.</param>
/// <param name="FreeDayMid">Mid-sleep on free days, in minutes after local midnight.</param>
public sealed record SocialJetlagData(int? Minutes, int? WorkdayMid, int? FreeDayMid, int WorkdayNights, int FreeNights);

/// <summary>How regular the person's sleep is and how far free days drift from workdays (#323). Worked out when asked; nothing is stored.</summary>
public class GetSleepTiming(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<GetSleepTimingInput, GetSleepTimingOutput>
{
    private const int TrendDays = 14;
    private const int MeanDays = 60;
    private const int MinForMean = 5;

    public async Task<GetSleepTimingOutput> Execute(GetSleepTimingInput input, CancellationToken ct = default)
    {
        if (input.Today.Year is < 2000 or > 9000) throw new BloomGeneralException("'today' must be today's date.");
        var user = await uow.Repo<IUserRepository>().ById(currentUser.UserId);
        if (!user.HasValue) throw new UserNotFoundException($"User not found | Id: {currentUser.UserId.Value}");
        if (user.Value.Preferences is not { HealthDataModule: true, SleepTiming: true }) return new GetSleepTimingOutput(null);

        // 60 days of trend, each over 14 nights, plus the noon before the first of them.
        var from = input.Today.AddDays(-(MeanDays + SleepTiming.WindowNights));
        var stored = await uow.Repo<ISleepSessionRepository>().ForUser(currentUser.UserId, from, input.Today.AddDays(1), ct);
        var sessions = HealthSourcePriority.PreferredSleepPerDay(stored).Select(ToSpan).ToList();

        var now = SleepTiming.Regularity(sessions, input.Today);
        var series = SleepTiming.RegularityTrend(sessions, input.Today, MeanDays);
        var values = series.Where(p => p.Value is not null).Select(p => p.Value!.Value).ToList();
        var jetlag = SleepTiming.SocialJetlag(sessions, input.Today);
        return new GetSleepTimingOutput(new SleepTimingData(
            new SleepRegularityData(
                now.Value is { } v ? Math.Round(v, 1) : null, now.Nights, now.NightsNeeded, now.Gap?.ToString(),
                values.Count >= MinForMean ? Math.Round(values.Average(), 1) : null,
                [.. series.TakeLast(TrendDays).Select(p => new SleepRegularityPoint(p.Date, p.Value is { } x ? Math.Round(x, 1) : null))]),
            new SocialJetlagData(jetlag.Minutes, jetlag.WorkdayMid, jetlag.FreeDayMid, jetlag.WorkdayNights, jetlag.FreeNights)));
    }

    private static SleepSpan ToSpan(SleepSession s) => new(s.StartUtc, s.EndUtc, s.UtcOffsetMinutes, s.Date,
        [.. (s.Stages?.Spans ?? []).Where(x => x.Kind == SleepStageKind.Awake).Select(x => (x.StartS, x.EndS))]);
}
