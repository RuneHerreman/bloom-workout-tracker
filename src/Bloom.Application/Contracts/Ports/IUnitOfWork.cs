using Bloom.Domain.Shared;

namespace Bloom.Application.Contracts.Ports;

public interface IUnitOfWork
{
    Task Do(CancellationToken ct = default);

    /// <summary>
    /// Lets go of everything read and not saved, so a change that failed isn't tried again with the next one. For a job that does
    /// one person after another; what was read before has to be read again.
    /// </summary>
    void Discard();

    Task Save<TRepository>(IAggregateRoot aggregateRoot) where TRepository : IRepository;
    TRepository Repo<TRepository>() where TRepository : IRepository;
}
