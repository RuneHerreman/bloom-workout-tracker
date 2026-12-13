using Bloom.Domain.TrainingPrograms;
using Bloom.Domain.Users;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Microsoft.EntityFrameworkCore;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Repositories;

public class TrainingProgramRepository(DomainDbContext context)
    : EfCoreGenericRepository<TrainingProgram, TrainingProgramId>(context), ITrainingProgramRepository
{
    public async Task<IReadOnlyList<TrainingProgram>> ForUser(UserId userId, CancellationToken ct = default) =>
        await Context.TrainingPrograms.Where(p => p.UserId == userId).OrderBy(p => p.Name).ToListAsync(ct);
}
