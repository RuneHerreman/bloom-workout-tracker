using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Health;

namespace Bloom.Application.Health;

/// <param name="Minute">Minutes after 00:00 UTC where the five-minute slot starts.</param>
/// <param name="Bpm">The average of the slot's readings.</param>
public sealed record HeartRateSlot(int Minute, int Bpm);

public sealed record GetHeartRateDayInput(DateOnly Date);

/// <summary>Empty when the day has no readings.</summary>
public sealed record GetHeartRateDayOutput(DateOnly Date, IReadOnlyList<HeartRateSlot> Slots);

/// <summary>The readings inside one (UTC) day from the preferred source, averaged per five minutes so a chart can draw them.</summary>
public class GetHeartRateDay(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<GetHeartRateDayInput, GetHeartRateDayOutput>
{
    private const int SlotSeconds = 5 * 60;

    public async Task<GetHeartRateDayOutput> Execute(GetHeartRateDayInput input, CancellationToken ct = default)
    {
        var days = await uow.Repo<IHeartRateDayRepository>().OnDate(currentUser.UserId, input.Date, ct);
        var day = days.OrderBy(d => HealthSourcePriority.Rank(d.Source)).ThenByDescending(d => d.UpdatedAt).FirstOrDefault();
        if (day is null) return new GetHeartRateDayOutput(input.Date, []);

        var slots = day.Samples.OffsetsS
            .Zip(day.Samples.Bpm)
            .GroupBy(s => s.First / SlotSeconds)
            .OrderBy(g => g.Key)
            .Select(g => new HeartRateSlot(g.Key * SlotSeconds / 60, (int)Math.Round(g.Average(s => s.Second))))
            .ToList();
        return new GetHeartRateDayOutput(input.Date, slots);
    }
}
