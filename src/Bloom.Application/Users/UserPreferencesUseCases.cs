using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Users;
using Bloom.Domain.Users.ValueObjects;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Users;

public sealed record GetUserPreferencesInput;

/// <summary>The user's settings, plus leaderboard visibility, which lives on the user but belongs on the same page.</summary>
public sealed record GetUserPreferencesOutput(UserPreferences Preferences, bool ShowOnLeaderboard);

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

        return new GetUserPreferencesOutput(user.Value.Preferences, user.Value.ShowOnLeaderboard);
    }
}

/// <param name="Changes">Settings to change; null ones stay as they are.</param>
/// <param name="ShowOnLeaderboard">Null keeps the current visibility.</param>
public sealed record UpdateUserPreferencesInput(PreferenceChanges Changes, bool? ShowOnLeaderboard);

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
        if (input.ShowOnLeaderboard is { } show)
            user.Value.SetLeaderboardVisibility(show);

        await repo.Save(user.Value);
        await uow.Do(ct);

        return new UpdateUserPreferencesOutput(user.Value.Preferences, user.Value.ShowOnLeaderboard);
    }
}
