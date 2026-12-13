using Bloom.Application.Contracts.Ports;
using Bloom.Domain.TrainingPrograms;

namespace Bloom.Application.Programs;

public sealed record ListProgramsInput;

public sealed record ListProgramsOutput(IReadOnlyList<ProgramData> Programs);

/// <summary>Your programs, by name.</summary>
public class ListPrograms(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<ListProgramsInput, ListProgramsOutput>
{
    public async Task<ListProgramsOutput> Execute(ListProgramsInput input, CancellationToken ct = default) =>
        new([.. (await uow.Repo<ITrainingProgramRepository>().ForUser(currentUser.UserId, ct)).Select(p => p.ToData())]);
}
