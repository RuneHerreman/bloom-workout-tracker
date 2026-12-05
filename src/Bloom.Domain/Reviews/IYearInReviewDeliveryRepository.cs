using Bloom.Domain.Shared;

namespace Bloom.Domain.Reviews;

public interface IYearInReviewDeliveryRepository : IRepository<YearInReviewDelivery, YearInReviewDeliveryId>
{
    /// <summary>The users who were already sent the email for <paramref name="year"/>.</summary>
    Task<IReadOnlySet<Users.UserId>> SentTo(int year, CancellationToken ct = default);
}
