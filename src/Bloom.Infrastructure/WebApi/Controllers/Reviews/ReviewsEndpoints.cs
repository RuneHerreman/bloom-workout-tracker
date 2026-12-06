using Bloom.Infrastructure.Auth;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.Routing;

namespace Bloom.Infrastructure.WebApi.Controllers.Reviews;

public static class ReviewsEndpoints
{
    public static RouteGroupBuilder MapReviewsEndpoints(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder reviewGroup = app.MapGroup("/review")
            .WithTags("Review")
            .RequireAuthorization();

        reviewGroup.MapGet("/period", GetPeriodSummaryController.Invoke)
            .WithName(nameof(GetPeriodSummaryController))
            .WithDescription("Review of any period between from and to (inclusive, yyyy-MM-dd, UTC, at most 366 days): sessions, volume, sets per muscle group, cardio, PRs, goal progress and health averages, compared with the previous period of equal length and the average of the four before it.");

        reviewGroup.MapGet("/year/{year:int}", GetYearInReviewController.Invoke)
            .WithName(nameof(GetYearInReviewController))
            .WithDescription("Year in review for a calendar year (UTC days): totals, PRs, top exercises, longest streak, best month, goal weeks and per-day activity for the heatmap.");

        return reviewGroup;
    }
}
