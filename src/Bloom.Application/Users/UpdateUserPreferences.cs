using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Users;
using Bloom.Domain.Users.ValueObjects;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Users;

/// <param name="ShowOnLeaderboard">Null keeps the current visibility.</param>
/// <param name="TimeZone">The device's IANA time zone, so recap emails arrive in the person's morning; null keeps it.</param>
public sealed record UpdateUserPreferencesInput(PreferenceChanges Changes, bool? ShowOnLeaderboard, string? TimeZone = null, string? Language = null);

public sealed record UpdateUserPreferencesOutput(UserPreferences Preferences, bool ShowOnLeaderboard);

public class UpdateUserPreferences(
    IUnitOfWork uow,
    ICurrentUser currentUser,
    ILogger<UpdateUserPreferences> logger
) : IUseCase<UpdateUserPreferencesInput, UpdateUserPreferencesOutput>
{
    public async Task<UpdateUserPreferencesOutput> Execute(UpdateUserPreferencesInput input, CancellationToken ct = default)
    {
        var userId = currentUser.UserId;
        logger.LogInformation("Updating preferences | Id: {UserId}", userId);

        var repo = uow.Repo<IUserRepository>();
        var user = await repo.ById(userId);
        if (!user.HasValue)
            throw new UserNotFoundException($"User not found | Id: {userId.Value}");

        user.Value.UpdatePreferences(input.Changes);
        user.Value.SetTimeZone(input.TimeZone);
        user.Value.SetLanguage(input.Language);
        if (input.ShowOnLeaderboard is { } show)
        {
            LeaderboardName.Ensure(show, user.Value.Username?.Value);
            user.Value.SetLeaderboardVisibility(show);
        }

        await repo.Save(user.Value);
        await uow.Do(ct);

        return new UpdateUserPreferencesOutput(user.Value.Preferences, user.Value.ShowOnLeaderboard);
    }
}
