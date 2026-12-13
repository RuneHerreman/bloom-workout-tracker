using Bloom.Application.Contracts.Ports;
using Bloom.Domain.TrainingPrograms;

namespace Bloom.Application.Programs;

/// <param name="StartDate">The first day; null stops the program.</param>
public sealed record SetProgramStartInput(Guid Id, DateOnly? StartDate, bool Repeats = false);

public sealed record SetProgramStartOutput(ProgramData Program);

/// <summary>Starts a program on a date (stopping the one that ran) or stops it (#156).</summary>
public class SetProgramStart(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<SetProgramStartInput, SetProgramStartOutput>
{
    public async Task<SetProgramStartOutput> Execute(SetProgramStartInput input, CancellationToken ct = default)
    {
        var repo = uow.Repo<ITrainingProgramRepository>();
        var program = await repo.Own(currentUser.UserId, input.Id);
        if (input.StartDate is { } date)
        {
            foreach (var other in (await repo.ForUser(currentUser.UserId, ct)).Where(p => p.Id != program.Id && p.StartDate is not null))
            {
                other.Stop();
                await repo.Save(other);
            }
            program.Start(date, input.Repeats);
        }
        else program.Stop();

        await repo.Save(program);
        await uow.Do(ct);
        return new SetProgramStartOutput(program.ToData());
    }
}
