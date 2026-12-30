using Bloom.Application.Contracts.Ports;
using Bloom.Application.SickDays;
using Bloom.Domain.Injuries;
using Bloom.Domain.Injuries.Enums;
using Bloom.Domain.Injuries.ValueObjects;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Injuries;

/// <param name="Id">Null adds one.</param>
/// <param name="Area">An <see cref="InjuryArea"/>.</param>
/// <param name="Side">Left, Right or null.</param>
/// <param name="End">The last day with it; null = still there.</param>
/// <param name="Avoid">The exercises to avoid.</param>
/// <param name="Fine">Suggested exercises the user says are fine.</param>
public sealed record SaveInjuryInput(Guid? Id, string Area, string? Side, DateOnly Start, DateOnly? End, IReadOnlyList<Guid> Avoid, IReadOnlyList<Guid> Fine);

public sealed record SaveInjuryOutput(InjuryData Injury);

/// <summary>Adds or changes an injury (#396). The program and the templates are left alone: flags and swaps are suggestions.</summary>
public class SaveInjury(IUnitOfWork uow, ICurrentUser currentUser, ISearchExerciseCatalogQuery exercises, TimeProvider time) : IUseCase<SaveInjuryInput, SaveInjuryOutput>
{
    public async Task<SaveInjuryOutput> Execute(SaveInjuryInput input, CancellationToken ct = default)
    {
        var area = Parse<InjuryArea>(input.Area) ?? throw new InvalidInjuryException("Pick a body area.");
        var side = input.Side is null ? (InjurySide?)null : Parse<InjurySide>(input.Side) ?? throw new InvalidInjuryException("The side is Left or Right.");
        // Clients send their local date, up to a day ahead of UTC.
        var latest = DateOnly.FromDateTime(time.GetUtcNow().UtcDateTime).AddDays(1);
        if (input.Start > latest || input.End > latest) throw new InvalidInjuryException("An injury can't be in the future.");

        Injury injury;
        try
        {
            List<InjuryExercise> chosen =
            [
                .. input.Avoid.Distinct().Select(id => InjuryExercise.Create(id, avoid: true)),
                .. input.Fine.Distinct().Except(input.Avoid).Select(id => InjuryExercise.Create(id, avoid: false)),
            ];
            if (input.Id is { } id)
            {
                injury = await uow.OwnInjury(currentUser, id);
                injury.Change(area, side, input.Start, input.End, chosen);
            }
            else injury = Injury.Create((await uow.UserWithSickDays(currentUser)).Id, area, side, input.Start, input.End, chosen);
        }
        catch (ArgumentException e) { throw new InvalidInjuryException(e.Message); }

        await uow.Repo<IInjuryRepository>().Save(injury);
        await uow.Do(ct);
        return new SaveInjuryOutput(injury.ToData(injury.IsActive ? await ExerciseSigns.Of(exercises, injury.UserId, ct) : []));
    }

    /// <summary>By name only: a number would pass <see cref="Enum.TryParse{T}(string, out T)"/>.</summary>
    internal static T? Parse<T>(string name) where T : struct, Enum => Enum.IsDefined(typeof(T), name) ? Enum.Parse<T>(name) : null;
}
