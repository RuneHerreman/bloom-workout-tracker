using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Health;

namespace Bloom.Application.Health;

/// <param name="StartMin">Minutes after the sleep started.</param>
public sealed record SleepStageSlice(SleepStageKind Stage, int StartMin, int EndMin);

/// <param name="Start">When the sleep started, on the sleeper's clock (with its UTC offset).</param>
/// <param name="Stages">The night over time; empty when the source sent only totals (or it was imported before Bloom kept them).</param>
public sealed record SleepNightData(DateTimeOffset Start, DateTimeOffset End, int AsleepMin, int? AwakeMin, int? LightMin, int? DeepMin, int? RemMin,
    IReadOnlyList<SleepStageSlice> Stages);

/// <param name="Date">The local date of waking up.</param>
public sealed record GetSleepNightInput(DateOnly Date);

/// <summary>Night is null when nothing was recorded.</summary>
public sealed record GetSleepNightOutput(DateOnly Date, SleepNightData? Night);

/// <summary>The main sleep (the longest) that ended on a morning, from the preferred source, with its stages over time.</summary>
public class GetSleepNight(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<GetSleepNightInput, GetSleepNightOutput>
{
    public async Task<GetSleepNightOutput> Execute(GetSleepNightInput input, CancellationToken ct = default)
    {
        var sleeps = await uow.Repo<ISleepSessionRepository>().ForUser(currentUser.UserId, input.Date, input.Date, ct);
        var night = sleeps
            .OrderBy(s => HealthSourcePriority.Rank(s.Source))
            .ThenByDescending(s => s.EndUtc - s.StartUtc)
            .FirstOrDefault();
        if (night is null) return new GetSleepNightOutput(input.Date, null);

        var offset = TimeSpan.FromMinutes(night.UtcOffsetMinutes);
        var stages = night.Stages?.Spans
            .Select(s => new SleepStageSlice(s.Kind, (int)Math.Round(s.StartS / 60.0), (int)Math.Round(s.EndS / 60.0)))
            .Where(s => s.EndMin > s.StartMin)
            .ToList() ?? [];
        return new GetSleepNightOutput(input.Date, new SleepNightData(
            new DateTimeOffset(night.StartUtc).ToOffset(offset), new DateTimeOffset(night.EndUtc).ToOffset(offset),
            night.AsleepMin, night.AwakeMin, night.LightMin, night.DeepMin, night.RemMin, stages));
    }
}
