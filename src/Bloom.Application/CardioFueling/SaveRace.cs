using Bloom.Application.Contracts.Ports;
using Bloom.Domain.CardioFueling;
using Bloom.Domain.CardioFueling.ValueObjects;

namespace Bloom.Application.CardioFueling;

public sealed record SaveRaceInput(
    Guid Id, string Name, DateOnly Date, TimeOnly StartTime, string Sport, decimal? DistanceKm, int Minutes, int? SwimMinutes, int? BikeMinutes,
    int? Transition1Minutes = null, int? Transition2Minutes = null, decimal? SwimKm = null, decimal? BikeKm = null, decimal? RunKm = null,
    string Effort = nameof(RaceEffort.AllOut), RaceCourseData? Course = null, RaceResultData? Result = null);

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
            input.DistanceKm, input.Minutes, input.SwimMinutes, input.BikeMinutes, input.Transition1Minutes, input.Transition2Minutes,
            input.SwimKm, input.BikeKm, input.RunKm, CardioFuelMapping.Parse<RaceEffort>(input.Effort),
            input.Course is { } c ? RaceCourse.Create(c.LengthM, c.HeightsM) : null,
            input.Result is { } r ? RaceResult.Create(r.Seconds, r.SwimSeconds, r.Transition1Seconds, r.BikeSeconds, r.Transition2Seconds, r.RunSeconds, r.Feel, r.WorkoutId) : null);
        fuel.SaveRace(race);
        await repo.Save(fuel);
        if (before is not null) await uow.FollowRace(currentUser.UserId, before, race, ct);
        await uow.Do(ct);
        return new SaveRaceOutput(fuel.ToData());
    }
}
