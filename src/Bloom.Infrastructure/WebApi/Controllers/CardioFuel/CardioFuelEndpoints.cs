using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;

namespace Bloom.Infrastructure.WebApi.Controllers.CardioFuel;

public static class CardioFuelEndpoints
{
    public static RouteGroupBuilder MapCardioFuelEndpoints(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder fuel = app.MapGroup("/cardio-fuel")
            .WithTags("CardioFuel")
            .RequireAuthorization();

        fuel.MapGet("/", GetCardioFuelController.Invoke)
            .WithName(nameof(GetCardioFuelController))
            .WithDescription("Your races, gut limit and how fueling went.");

        fuel.MapPut("/races/{Id:guid}", SaveRaceController.Invoke)
            .WithName(nameof(SaveRaceController))
            .WithDescription("Add a race under an id of your own, or change it.");

        fuel.MapDelete("/races/{Id:guid}", DeleteRaceController.Invoke)
            .WithName(nameof(DeleteRaceController))
            .WithDescription("Remove a race.");

        fuel.MapPut("/limit", SetGutLimitController.Invoke)
            .WithName(nameof(SetGutLimitController))
            .WithDescription("Set the grams of carbs per hour your stomach takes (30 to 90).");

        fuel.MapPut("/intakes/{WorkoutId:guid}", LogFuelIntakeController.Invoke)
            .WithName(nameof(LogFuelIntakeController))
            .WithDescription("Record what you took during a workout and how your stomach was.");

        return fuel;
    }
}
