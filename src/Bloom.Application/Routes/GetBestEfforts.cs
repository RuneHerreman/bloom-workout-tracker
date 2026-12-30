using Bloom.Application.Contracts.Ports;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.Routes;

namespace Bloom.Application.Routes;

public sealed record GetBestEffortsInput;

/// <param name="Key">See <see cref="BestEffortData.Key"/>.</param>
/// <param name="Sport">"Running" or "Cycling".</param>
/// <param name="Activities">How many activities have an effort of this kind.</param>
/// <param name="Best">The user's best of this kind today.</param>
/// <param name="Progression">Every time the record improved, oldest first; it starts with the baseline (the first effort) and ends with <paramref name="Best"/>.</param>
public sealed record BestEffortRecordData(
    string Key,
    string Label,
    string Kind,
    string Sport,
    int Activities,
    BestEffortEntryData Best,
    IReadOnlyList<BestEffortEntryData> Progression);

/// <param name="Records">One per kind of effort the user has data for, in catalogue order (shortest run distance first).</param>
public sealed record GetBestEffortsOutput(IReadOnlyList<BestEffortRecordData> Records);

/// <summary>The user's personal records over every activity: best 400 m ... marathon, best 5/20/60 minutes, and how they got there.</summary>
public class GetBestEfforts(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<GetBestEffortsInput, GetBestEffortsOutput>
{
    public async Task<GetBestEffortsOutput> Execute(GetBestEffortsInput input, CancellationToken ct = default)
    {
        var flagged = BestEffortRecords.Flag(await uow.Repo<IActivityRouteRepository>().BestEffortsOf(currentUser.UserId, WorkoutKinds.Workout, ct));

        var records = new List<BestEffortRecordData>();
        foreach (var def in BestEffortCatalogue.All)
        {
            if (!flagged.TryGetValue(def.Key, out var entries)) continue;
            var best = entries.First(e => e.Effort.IsRecord);
            var progression = entries.Where((e, i) => i == 0 || e.Effort.IsPr).ToList();
            records.Add(new BestEffortRecordData(def.Key, def.Label, def.Kind.ToString(), def.Sport.ToString(), entries.Count, best, progression));
        }
        return new GetBestEffortsOutput(records);
    }
}
