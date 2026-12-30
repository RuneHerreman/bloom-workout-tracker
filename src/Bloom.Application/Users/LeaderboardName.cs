using Bloom.Shared.Exceptions;

namespace Bloom.Application.Users;

/// <summary>The words for "no username, no leaderboard", the same wherever someone runs into it.</summary>
internal static class LeaderboardName
{
    public static void Ensure(bool showOnLeaderboard, string? username)
    {
        if (showOnLeaderboard && string.IsNullOrWhiteSpace(username))
            throw new BloomGeneralException("Pick a username first: it's how others see you on the leaderboard.");
    }
}
