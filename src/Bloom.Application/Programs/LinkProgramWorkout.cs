using Bloom.Application.Contracts.Ports;
using Bloom.Domain.TrainingPrograms;

namespace Bloom.Application.Programs;

/// <param name="Date">The day the workout was planned on.</param>
/// <param name="WorkoutId">The logged workout that did it; null = none of them did.</param>
public sealed record LinkProgramWorkoutInput(Guid Id, DateOnly Date, Guid? WorkoutId);

public sealed record LinkProgramWorkoutOutput(ProgramData Program);

/// <summary>Puts right which logged workout did a planned one, when the match by template or sport is wrong.</summary>
public class LinkProgramWorkout(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<LinkProgramWorkoutInput, LinkProgramWorkoutOutput>
{
    public async Task<LinkProgramWorkoutOutput> Execute(LinkProgramWorkoutInput input, CancellationToken ct = default)
    {
        var repo = uow.Repo<ITrainingProgramRepository>();
        var program = await repo.Own(currentUser.UserId, input.Id);
        program.Link(input.Date, input.WorkoutId);
        await repo.Save(program);
        await uow.Do(ct);
        return new LinkProgramWorkoutOutput(program.ToData());
    }
}
