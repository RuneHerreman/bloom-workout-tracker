using Bloom.Domain.Shared;

namespace Bloom.Domain.Reviews;

public interface IRecapDeliveryRepository : IRepository<RecapDelivery, RecapDeliveryId>
{
    /// <summary>The users who were already sent the recap of the period starting on <paramref name="periodStart"/>.</summary>
    Task<IReadOnlySet<Users.UserId>> SentTo(RecapKind kind, DateOnly periodStart, CancellationToken ct = default);
}
