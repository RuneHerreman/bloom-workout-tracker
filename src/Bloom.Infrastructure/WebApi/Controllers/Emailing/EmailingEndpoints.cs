using Bloom.Infrastructure.Auth;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.Routing;

namespace Bloom.Infrastructure.WebApi.Controllers.Emailing;

public static class EmailingEndpoints
{
    public static RouteGroupBuilder MapEmailingEndpoints(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder group = app.MapGroup("/email")
            .WithTags("Email");

        group.MapPost("/test", SendTestEmailController.Invoke)
            .WithName(nameof(SendTestEmailController))
            .WithDescription("Send a test email to the signed-in user's address. 409 when this instance has no SMTP server configured.")
            .RequireAuthorization()
            .SessionOnly();

        return group;
    }
}
