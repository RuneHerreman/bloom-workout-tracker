using Bloom.Application.Contracts.Ports;
using Bloom.Domain.CardioFueling;
using Bloom.Domain.CardioFueling.ValueObjects;

namespace Bloom.Application.CardioFueling;

public sealed record LogFuelIntakeInput(Guid WorkoutId, DateTime At, int Minutes, int Grams, string Stomach);

public sealed record LogFuelIntakeOutput(CardioFuelData Fuel);

/// <summary>Records what you took during a workout and how it went.</summary>
public class LogFuelIntake(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<LogFuelIntakeInput, LogFuelIntakeOutput>
{
    public async Task<LogFuelIntakeOutput> Execute(LogFuelIntakeInput input, CancellationToken ct = default)
    {
        var repo = uow.Repo<ICardioFuelRepository>();
        var found = await repo.ForUser(currentUser.UserId, ct);
        var fuel = found.HasValue ? found.Value : CardioFuel.Create(currentUser.UserId);
        fuel.Log(FuelIntake.Create(
            input.WorkoutId, input.At.ToUniversalTime(), input.Minutes, input.Grams, CardioFuelMapping.Parse<Stomach>(input.Stomach)));
        await repo.Save(fuel);
        await uow.Do(ct);
        return new LogFuelIntakeOutput(fuel.ToData());
    }
}
