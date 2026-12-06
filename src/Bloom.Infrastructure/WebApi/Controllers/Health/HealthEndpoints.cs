using Bloom.Infrastructure.Auth;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.Routing;

namespace Bloom.Infrastructure.WebApi.Controllers.Health;

public static class HealthEndpoints
{
    public static RouteGroupBuilder MapHealthEndpoints(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder healthGroup = app.MapGroup("/health")
            .WithTags("Health")
            .RequireAuthorization();

        healthGroup.MapGet("", GetHealthDataController.Invoke)
            .WithName(nameof(GetHealthDataController))
            .WithDescription("Steps, sleep and heart metrics between from and to (inclusive, yyyy-MM-dd), one source per day: when several report the same day the preferred one is returned.");

        return healthGroup;
    }
}
