using Bloom.Application.Contracts.Ports;
using Bloom.Domain.CardioFueling;
using Bloom.Domain.TrainingPrograms;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Programs;

/// <param name="StartDate">The first day; null stops the program.</param>
/// <param name="RaceId">A race saved under Cardio fuel: the program ends on race day (#352).</param>
public sealed record SetProgramStartInput(Guid Id, DateOnly? StartDate, bool Repeats = false, Guid? RaceId = null);

public sealed record SetProgramStartOutput(ProgramData Program);

/// <summary>Starts a program on a date (stopping the one that ran), optionally aimed at a race, or stops it (#156, #352).</summary>
public class SetProgramStart(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<SetProgramStartInput, SetProgramStartOutput>
{
    public async Task<SetProgramStartOutput> Execute(SetProgramStartInput input, CancellationToken ct = default)
    {
        var repo = uow.Repo<ITrainingProgramRepository>();
        var program = await repo.Own(currentUser.UserId, input.Id);
        if (input.StartDate is { } date)
        {
            DateOnly? raceDate = null;
            if (input.RaceId is { } raceId)
            {
                var fuel = await uow.Repo<ICardioFuelRepository>().ForUser(currentUser.UserId, ct);
                raceDate = fuel.HasValue && fuel.Value.Races.FirstOrDefault(r => r.Id == raceId) is { } race
                    ? race.Date
                    : throw new BloomGeneralException("That race isn't saved under Cardio fuel.");
            }
            foreach (var other in (await repo.ForUser(currentUser.UserId, ct)).Where(p => p.Id != program.Id && p.StartDate is not null))
            {
                other.Stop();
                await repo.Save(other);
            }
            program.Start(date, input.Repeats, input.RaceId, raceDate);
        }
        else program.Stop();

        await repo.Save(program);
        await uow.Do(ct);
        return new SetProgramStartOutput(program.ToData());
    }
}
