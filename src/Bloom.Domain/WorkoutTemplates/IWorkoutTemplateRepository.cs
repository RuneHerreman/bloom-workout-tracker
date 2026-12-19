using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.WorkoutTemplates;

public interface IWorkoutTemplateRepository : IRepository<WorkoutTemplate, WorkoutTemplateId>
{
    /// <summary>The user's templates with these ids, in one query.</summary>
    Task<IReadOnlyList<WorkoutTemplate>> ByIds(UserId userId, IReadOnlyCollection<WorkoutTemplateId> ids, CancellationToken ct = default);
}
