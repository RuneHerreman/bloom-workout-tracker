using Bloom.Domain.Users;
using Bloom.Domain.WorkoutTemplates;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Microsoft.EntityFrameworkCore;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Repositories;

public class WorkoutTemplateRepository(DomainDbContext context) : EfCoreGenericRepository<WorkoutTemplate, WorkoutTemplateId>(context), IWorkoutTemplateRepository
{
    public async Task<IReadOnlyList<WorkoutTemplate>> ByIds(UserId userId, IReadOnlyCollection<WorkoutTemplateId> ids, CancellationToken ct = default) =>
        await Context.WorkoutTemplates.Where(t => t.UserId == userId && ids.Contains(t.Id)).ToListAsync(ct);
}
