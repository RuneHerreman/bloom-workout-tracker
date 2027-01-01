using Bloom.Application.Contracts.Ports;
using Bloom.Domain.CardioFueling;
using Bloom.Domain.CardioFueling.ValueObjects;

namespace Bloom.Application.CardioFueling;

public sealed record SaveRaceInput(Guid Id, string Name, DateOnly Date, TimeOnly StartTime, string Sport, decimal? DistanceKm, int Minutes, int? SwimMinutes, int? BikeMinutes);

public sealed record SaveRaceOutput(CardioFuelData Fuel);

/// <summary>Adds a race or changes it. A program and goal aimed at it move along with its date.</summary>
public class SaveRace(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<SaveRaceInput, SaveRaceOutput>
{
    public async Task<SaveRaceOutput> Execute(SaveRaceInput input, CancellationToken ct = default)
    {
        var repo = uow.Repo<ICardioFuelRepository>();
        var found = await repo.ForUser(currentUser.UserId, ct);
        var fuel = found.HasValue ? found.Value : CardioFuel.Create(currentUser.UserId);
        var before = fuel.Races.FirstOrDefault(r => r.Id == input.Id);
        var race = Race.Create(
            input.Id, input.Name, input.Date, input.StartTime, CardioFuelMapping.Parse<FuelSport>(input.Sport),
            input.DistanceKm, input.Minutes, input.SwimMinutes, input.BikeMinutes);
        fuel.SaveRace(race);
        await repo.Save(fuel);
        if (before is not null) await uow.FollowRace(currentUser.UserId, before, race, ct);
        await uow.Do(ct);
        return new SaveRaceOutput(fuel.ToData());
    }
}
