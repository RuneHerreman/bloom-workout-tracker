using System.ComponentModel.DataAnnotations;
using Bloom.Application.ActivitySources;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.LoggedWorkouts.Enums;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.ActivityInbox;

public sealed record AcceptInboxActivityRequest(
    [FromRoute] Guid Id,
    /// <summary>What it is logged as: Workout (when left out) or Everyday.</summary>
    [FromQuery][property: EnumDataType(typeof(WorkoutKind))] WorkoutKind? Kind,
    [FromServices] IUseCase<AcceptInboxActivityInput, AcceptInboxActivityOutput> UseCase
);

public static class AcceptInboxActivityController
{
    public static async Task<Ok<AcceptInboxActivityOutput>> Invoke([AsParameters] AcceptInboxActivityRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new AcceptInboxActivityInput(request.Id, request.Kind ?? WorkoutKind.Workout), ct));
}
