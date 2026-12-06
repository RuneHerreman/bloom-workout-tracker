using Bloom.Infrastructure.Auth;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.Routing;

namespace Bloom.Infrastructure.WebApi.Controllers.Leaderboard;

public static class LeaderboardEndpoints
{
    public static RouteGroupBuilder MapLeaderboardEndpoints(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder leaderboardGroup = app.MapGroup("/leaderboard")
            .WithTags("Leaderboard")
            .RequireAuthorization();

        leaderboardGroup.MapGet("", GetMonthlyLeaderboardController.Invoke)
            .WithName(nameof(GetMonthlyLeaderboardController))
            .WithDescription("Monthly leaderboard across all users: training volume, new PRs and active days. Defaults to the current month (UTC).");

        return leaderboardGroup;
    }
}
