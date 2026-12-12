using Bloom.Application.Contracts.Ports;
using Bloom.Domain.ActivitySources;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.ActivitySources;

public sealed record DisconnectActivitySourceInput(string Source);

/// <summary>Drops the connection; workouts already imported stay.</summary>
public class DisconnectActivitySource(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<DisconnectActivitySourceInput>
{
    public async Task Execute(DisconnectActivitySourceInput input, CancellationToken ct = default)
    {
        var repo = uow.Repo<IActivitySourceConnectionRepository>();
        var connection = await repo.ByUserId(currentUser.UserId, input.Source, ct);
        if (!connection.HasValue)
            throw new ActivitySourceNotConnectedException($"{input.Source} is not connected");

        await repo.Remove(connection.Value);
        await uow.Do(ct);
    }
}
