using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.Insights;

public interface IInsightFeedbackRepository : IRepository<InsightFeedback, InsightFeedbackId>
{
    Task<IReadOnlyList<InsightFeedback>> ForUser(UserId userId, CancellationToken ct = default);
}
