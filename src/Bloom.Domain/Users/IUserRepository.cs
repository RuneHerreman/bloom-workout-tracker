using Aornis;
using Bloom.Domain.Shared;
using Bloom.Domain.Users.ValueObjects;

namespace Bloom.Domain.Users;

public interface IUserRepository : IRepository<User, UserId>
{
    Task<bool> ExistsByEmail(Email email);
    Task<Optional<User>> ByEmail(Email email);

    /// <summary>The users who turned on Notifications → Year in review email. Preferences are stored as one document, so this filters after loading.</summary>
    Task<IReadOnlyList<User>> OptedInToYearInReviewEmail(CancellationToken ct = default);

    /// <summary>The users who turned on the weekly or monthly recap email.</summary>
    Task<IReadOnlyList<User>> OptedInToRecapEmail(CancellationToken ct = default);

    /// <summary>The users with the Cardio &amp; routes module on (the default). Preferences are one document, so this filters after loading.</summary>
    Task<IReadOnlyList<User>> WithCardioModuleOn(CancellationToken ct = default);

    /// <summary>Users with Nutrition and Expenditure estimate both on.</summary>
    Task<IReadOnlyList<User>> WithExpenditureEstimateOn(CancellationToken ct = default);

    /// <summary>Users with Nutrition and Weekly check-in both on.</summary>
    Task<IReadOnlyList<User>> WithWeeklyCheckInOn(CancellationToken ct = default);
}
