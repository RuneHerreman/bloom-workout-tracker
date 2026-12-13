using Bloom.Application.Contracts.Ports;
using Bloom.Domain.TrainingPrograms;

namespace Bloom.Application.Programs;

/// <param name="Date">The day the workout was planned on.</param>
/// <param name="To">Where it goes; null skips it, <paramref name="Date"/> puts it back.</param>
public sealed record MoveProgramWorkoutInput(Guid Id, DateOnly Date, DateOnly? To);

public sealed record MoveProgramWorkoutOutput(ProgramData Program);

/// <summary>Moves or skips one planned workout within its week; the other weeks stay (#156).</summary>
public class MoveProgramWorkout(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<MoveProgramWorkoutInput, MoveProgramWorkoutOutput>
{
    public async Task<MoveProgramWorkoutOutput> Execute(MoveProgramWorkoutInput input, CancellationToken ct = default)
    {
        var repo = uow.Repo<ITrainingProgramRepository>();
        var program = await repo.Own(currentUser.UserId, input.Id);
        program.Move(input.Date, input.To);
        await repo.Save(program);
        await uow.Do(ct);
        return new MoveProgramWorkoutOutput(program.ToData());
    }
}
