using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Users;
using Bloom.Domain.Users.ValueObjects;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Users;

public sealed record GetUserPreferencesInput;

/// <summary>The user's settings, plus leaderboard visibility, which lives on the user but belongs on the same page.</summary>
/// <param name="TimeZone">The user's IANA time zone; null when no device told it yet.</param>
public sealed record GetUserPreferencesOutput(UserPreferences Preferences, bool ShowOnLeaderboard, string? TimeZone = null);

public class GetUserPreferences(
    IUnitOfWork uow,
    ICurrentUser currentUser
) : IUseCase<GetUserPreferencesInput, GetUserPreferencesOutput>
{
    public async Task<GetUserPreferencesOutput> Execute(GetUserPreferencesInput input, CancellationToken ct = default)
    {
        var user = await uow.Repo<IUserRepository>().ById(currentUser.UserId);
        if (!user.HasValue)
            throw new UserNotFoundException($"User not found | Id: {currentUser.UserId.Value}");

        return new GetUserPreferencesOutput(user.Value.Preferences, user.Value.ShowOnLeaderboard, user.Value.TimeZone);
    }
}
