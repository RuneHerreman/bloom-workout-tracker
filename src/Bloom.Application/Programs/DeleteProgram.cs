using Bloom.Application.Contracts.Ports;
using Bloom.Domain.TrainingPrograms;

namespace Bloom.Application.Programs;

public sealed record DeleteProgramInput(Guid Id);

public sealed record DeleteProgramOutput;

/// <summary>Removes a program; templates and logged workouts stay.</summary>
public class DeleteProgram(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<DeleteProgramInput, DeleteProgramOutput>
{
    public async Task<DeleteProgramOutput> Execute(DeleteProgramInput input, CancellationToken ct = default)
    {
        var repo = uow.Repo<ITrainingProgramRepository>();
        await repo.Remove(await repo.Own(currentUser.UserId, input.Id));
        await uow.Do(ct);
        return new DeleteProgramOutput();
    }
}
