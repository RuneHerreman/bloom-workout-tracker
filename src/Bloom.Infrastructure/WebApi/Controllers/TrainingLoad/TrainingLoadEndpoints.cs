using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;

namespace Bloom.Infrastructure.WebApi.Controllers.TrainingLoad;

public static class TrainingLoadEndpoints
{
    public static RouteGroupBuilder MapTrainingLoadEndpoints(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder group = app.MapGroup("/training-load")
            .WithTags("Training load")
            .RequireAuthorization();

        group.MapGet("", GetTrainingLoadController.Invoke)
            .WithName(nameof(GetTrainingLoadController))
            .WithDescription("Daily session-RPE load with fitness, fatigue and form between from and to (inclusive, yyyy-MM-dd), and TRIMP for cardio with a heart rate. Null when Training science is off.");

        return group;
    }
}
