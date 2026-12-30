using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Infrastructure.WebApi.Controllers.Responses;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.LoggedWorkouts;

public sealed record GetUserLoggedWorkoutsRequest(
    [FromQuery] string? Name,
    [FromQuery] DateTime? From,
    [FromQuery] DateTime? To,
    [FromQuery] string? Gear,
    /// <summary>False leaves the GPS tracks out (megabytes each) and marks <c>hasRoute</c> instead; a log's own GET brings them.</summary>
    [FromQuery] bool? Tracks,
    /// <summary>Workout (when left out), Everyday or All.</summary>
    [FromQuery][property: EnumDataType(typeof(WorkoutKinds))] WorkoutKinds? Kind,
    [FromServices] IUseCase<FindUserLoggedWorkoutsInput, FindUserLoggedWorkoutsOutput> UseCase
);

public static class GetUserLoggedWorkoutsController
{
    public static async Task<Results<Ok<List<LoggedWorkout>>, BadRequest>> Invoke(
        [AsParameters] GetUserLoggedWorkoutsRequest request,
        CancellationToken ct
    )
    {
        var output = await request.UseCase.Execute(new FindUserLoggedWorkoutsInput(
            request.Name,
            request.From,
            request.To,
            request.Gear,
            request.Tracks ?? true,
            request.Kind ?? WorkoutKinds.Workout
        ), ct);

        return TypedResults.Ok(
            output.Logs
                .Select(l => l.ToResponse(tracks: request.Tracks ?? true))
                .ToList()
        );
    }
}
