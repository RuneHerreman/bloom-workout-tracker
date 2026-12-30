using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Injuries;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Injuries;

public sealed record GetInjuriesInput;

/// <param name="Injuries">The latest first; empty when Sick days and injuries are switched off.</param>
public sealed record GetInjuriesOutput(IReadOnlyList<InjuryData> Injuries);

/// <summary>Every injury, past and present, with the exercises to avoid (#396).</summary>
public class GetInjuries(IUnitOfWork uow, ICurrentUser currentUser, ISearchExerciseCatalogQuery exercises) : IUseCase<GetInjuriesInput, GetInjuriesOutput>
{
    public async Task<GetInjuriesOutput> Execute(GetInjuriesInput input, CancellationToken ct = default)
    {
        var user = await uow.Repo<IUserRepository>().ById(currentUser.UserId);
        if (!user.HasValue) throw new UserNotFoundException($"User not found | Id: {currentUser.UserId.Value}");
        if (!user.Value.Preferences.SickDaysModule) return new GetInjuriesOutput([]);
        var injuries = await uow.Repo<IInjuryRepository>().ForUser(user.Value.Id, ct);
        // Only an injury that's still there needs the catalog, to keep its exercises out of the swaps.
        var signs = injuries.Any(i => i.IsActive) ? await ExerciseSigns.Of(exercises, user.Value.Id, ct) : [];
        return new GetInjuriesOutput([.. injuries.Select(i => i.ToData(signs))]);
    }
}
