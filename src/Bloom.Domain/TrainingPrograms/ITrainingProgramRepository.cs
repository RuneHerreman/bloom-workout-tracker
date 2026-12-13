using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.TrainingPrograms;

public interface ITrainingProgramRepository : IRepository<TrainingProgram, TrainingProgramId>
{
    /// <summary>The user's programs, by name.</summary>
    Task<IReadOnlyList<TrainingProgram>> ForUser(UserId userId, CancellationToken ct = default);
}
