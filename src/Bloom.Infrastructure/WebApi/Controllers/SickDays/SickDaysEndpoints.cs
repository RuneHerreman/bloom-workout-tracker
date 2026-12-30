using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;

namespace Bloom.Infrastructure.WebApi.Controllers.SickDays;

public static class SickDaysEndpoints
{
    public static RouteGroupBuilder MapSickDaysEndpoints(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder periods = app.MapGroup("/sick-periods")
            .WithTags("Sick days")
            .RequireAuthorization();

        periods.MapGet("/", GetSickPeriodsController.Invoke)
            .WithName(nameof(GetSickPeriodsController))
            .WithDescription("Every period the user was sick, the latest first; empty when Sick days are switched off.");

        periods.MapPost("/", CreateSickPeriodController.Invoke)
            .WithName(nameof(CreateSickPeriodController))
            .WithDescription("Mark a sick period. Without an end it is still going. Two periods can't overlap.");

        periods.MapPut("/{Id:guid}", UpdateSickPeriodController.Invoke)
            .WithName(nameof(UpdateSickPeriodController))
            .WithDescription("Change the days of a sick period. The program is left alone.");

        periods.MapDelete("/{Id:guid}", DeleteSickPeriodController.Invoke)
            .WithName(nameof(DeleteSickPeriodController))
            .WithDescription("Remove a sick period: its days count again.");

        periods.MapGet("/{Id:guid}/return", GetSickReturnController.Invoke)
            .WithName(nameof(GetSickReturnController))
            .WithDescription("Where the running program can be picked up after this period; null when there is nothing to choose.");

        periods.MapPost("/{Id:guid}/end", EndSickPeriodController.Invoke)
            .WithName(nameof(EndSickPeriodController))
            .WithDescription("End a sick period, bring back the workouts skipped ahead, and pick the program up where asked.");

        periods.MapPut("/question", AnswerSickQuestionController.Invoke)
            .WithName(nameof(AnswerSickQuestionController))
            .WithDescription("The question about sick days is answered: the same unusual nights don't ask again.");

        return periods;
    }
}
