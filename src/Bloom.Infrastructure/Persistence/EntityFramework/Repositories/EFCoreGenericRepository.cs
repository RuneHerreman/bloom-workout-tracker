using Aornis;
using Bloom.Domain.Shared;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Microsoft.EntityFrameworkCore;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Repositories;

public abstract class EfCoreGenericRepository<TAggregateRoot, TId>(
    DomainDbContext context
) : IRepository<TAggregateRoot, TId>
    where TAggregateRoot : AggregateRoot<TId>
    where TId : struct, IEntityId
{
    protected DomainDbContext Context { get; } = context;

    public virtual Task<bool> Exists(TId id)
    {
        return Context
            .Set<TAggregateRoot>()
            .AnyAsync(aggregateRoot => aggregateRoot.Id.Equals(id));
    }

    public virtual async Task<Optional<TAggregateRoot>> ById(TId id)
    {
        var entity = await Context.Set<TAggregateRoot>().FindAsync(id);
        return Optional.Of(entity);
    }

    public virtual Task Save(TAggregateRoot aggregateRoot)
    {
        if (Context.Entry(aggregateRoot).State == EntityState.Detached)
            return Context.Set<TAggregateRoot>().AddAsync(aggregateRoot).AsTask();

        return Task.CompletedTask;
    }

    public virtual Task Remove(TAggregateRoot aggregateRoot)
    {
        Context.Set<TAggregateRoot>().Remove(aggregateRoot);
        return Task.CompletedTask;
    }
}
