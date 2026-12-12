using Bloom.Application.Contracts.Ports;
using Bloom.Domain.ActivitySources;

namespace Bloom.Application.ActivitySources;

public sealed record GetActivitySourceStatusInput(string Source);
public sealed record GetActivitySourceStatusOutput(bool Connected, string? AccountName, DateTime? ConnectedAt);

public class GetActivitySourceStatus(IUnitOfWork uow, ICurrentUser currentUser)
    : IUseCase<GetActivitySourceStatusInput, GetActivitySourceStatusOutput>
{
    public async Task<GetActivitySourceStatusOutput> Execute(GetActivitySourceStatusInput input, CancellationToken ct = default)
    {
        var connection = await uow.Repo<IActivitySourceConnectionRepository>().ByUserId(currentUser.UserId, input.Source, ct);
        return connection.HasValue
            ? new GetActivitySourceStatusOutput(true, connection.Value.AccountName, connection.Value.ConnectedAt)
            : new GetActivitySourceStatusOutput(false, null, null);
    }
}
