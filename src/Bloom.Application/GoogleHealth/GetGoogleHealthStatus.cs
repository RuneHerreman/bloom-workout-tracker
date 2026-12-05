using Bloom.Application.Contracts.Ports;
using Bloom.Domain.GoogleHealth;

namespace Bloom.Application.GoogleHealth;

public sealed record GetGoogleHealthStatusInput;

/// <param name="Webhooks">New data arrives within a minute (a webhook subscription exists); otherwise once a day.</param>
public sealed record GetGoogleHealthStatusOutput(bool Connected, DateTime? ConnectedAt, DateTime? LastSyncedAt, bool Webhooks);

public class GetGoogleHealthStatus(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<GetGoogleHealthStatusInput, GetGoogleHealthStatusOutput>
{
    public async Task<GetGoogleHealthStatusOutput> Execute(GetGoogleHealthStatusInput input, CancellationToken ct = default)
    {
        var conn = await uow.Repo<IGoogleHealthConnectionRepository>().ByUserId(currentUser.UserId, ct);
        return conn.HasValue
            ? new GetGoogleHealthStatusOutput(true, conn.Value.ConnectedAt, conn.Value.LastSyncedAt, conn.Value.SubscriptionId is not null)
            : new GetGoogleHealthStatusOutput(false, null, null, false);
    }
}
