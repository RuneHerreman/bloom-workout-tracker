using Bloom.Application.Contracts.Ports;

namespace Bloom.Application.Reviews;

public sealed record ComparePeriodsInput(DateOnly FirstFrom, DateOnly FirstTo, DateOnly SecondFrom, DateOnly SecondTo);

/// <param name="Prs">Records set in the period.</param>
public sealed record PeriodFigures(
    DateOnly From, DateOnly To, decimal Sessions, decimal ActiveDays, decimal Sets, decimal VolumeKg,
    decimal CardioDistanceKm, decimal CardioMinutes, int Prs);

/// <param name="Change">The second minus the first.</param>
/// <param name="ChangePct">Null when the first is 0.</param>
public sealed record FigureChange(string Name, decimal First, decimal Second, decimal Change, decimal? ChangePct);

public sealed record ComparePeriodsOutput(PeriodFigures First, PeriodFigures Second, IReadOnlyList<FigureChange> Changes);

/// <summary>Two periods of training side by side, with how much the second is up or down on the first.</summary>
public class ComparePeriods(IUseCase<GetPeriodSummaryInput, GetPeriodSummaryOutput> summary)
    : IUseCase<ComparePeriodsInput, ComparePeriodsOutput>
{
    public async Task<ComparePeriodsOutput> Execute(ComparePeriodsInput input, CancellationToken ct = default)
    {
        var first = Figures(await summary.Execute(new GetPeriodSummaryInput(input.FirstFrom, input.FirstTo), ct));
        var second = Figures(await summary.Execute(new GetPeriodSummaryInput(input.SecondFrom, input.SecondTo), ct));

        return new ComparePeriodsOutput(first, second,
        [
            Change("sessions", first.Sessions, second.Sessions),
            Change("activeDays", first.ActiveDays, second.ActiveDays),
            Change("sets", first.Sets, second.Sets),
            Change("volumeKg", first.VolumeKg, second.VolumeKg),
            Change("cardioDistanceKm", first.CardioDistanceKm, second.CardioDistanceKm),
            Change("cardioMinutes", first.CardioMinutes, second.CardioMinutes),
            Change("prs", first.Prs, second.Prs),
        ]);
    }

    private static PeriodFigures Figures(GetPeriodSummaryOutput s) => new(
        s.From, s.To, s.Current.Sessions, s.Current.ActiveDays, s.Current.Sets, s.Current.VolumeKg,
        s.Current.Cardio.DistanceKm, s.Current.Cardio.DurationMinutes, s.Prs.Count);

    private static FigureChange Change(string name, decimal first, decimal second) =>
        new(name, first, second, second - first, first == 0 ? null : decimal.Round((second - first) / first * 100, 1));
}
