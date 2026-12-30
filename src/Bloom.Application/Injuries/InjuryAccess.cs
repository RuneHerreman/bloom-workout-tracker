using Bloom.Application.Contracts.Ports;
using Bloom.Application.SickDays;
using Bloom.Domain.Injuries;
using Bloom.Domain.Shared;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Injuries;

/// <param name="Side">Left or Right; null for both or an area without sides.</param>
/// <param name="Start">The first day with it.</param>
/// <param name="End">The last day with it; null = still there.</param>
/// <param name="Avoid">The exercises to avoid.</param>
/// <param name="Fine">The exercises the area suggests avoiding that the user says are fine.</param>
/// <param name="NotAsSwap">Exercises the area probably affects that the user wasn't asked about: no good to swap to. Empty once it's over.</param>
public sealed record InjuryData(
    Guid Id, string Area, string? Side, DateOnly Start, DateOnly? End, IReadOnlyList<Guid> Avoid, IReadOnlyList<Guid> Fine, IReadOnlyList<Guid> NotAsSwap);

internal static class InjuryAccess
{
    /// <summary>The current user's injury; someone else's is as good as missing.</summary>
    public static async Task<Injury> OwnInjury(this IUnitOfWork uow, ICurrentUser currentUser, Guid id)
    {
        await uow.UserWithSickDays(currentUser);
        var injury = await uow.Repo<IInjuryRepository>().ById(EntityId.New<InjuryId>(id));
        return injury.HasValue && injury.Value.UserId == currentUser.UserId
            ? injury.Value
            : throw new InjuryNotFoundException($"Injury not found | Id: {id}");
    }

    public static InjuryData ToData(this Injury injury, IReadOnlyList<ExerciseSigns> exercises)
    {
        var asked = injury.Exercises.Select(e => e.ExerciseId).ToHashSet();
        return new InjuryData(injury.Id.Value, injury.Area.ToString(), injury.Side?.ToString(), injury.StartDate, injury.EndDate,
            [.. injury.Exercises.Where(e => e.Avoid).Select(e => e.ExerciseId)],
            [.. injury.Exercises.Where(e => !e.Avoid).Select(e => e.ExerciseId)],
            injury.IsActive ? [.. exercises.Where(e => !asked.Contains(e.Id) && e.ProbablyAffectedBy(injury.Area)).Select(e => e.Id)] : []);
    }
}
