using Bloom.Application.Contracts.Ports;
using Bloom.Application.Users;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Users;

public sealed record GetUserPreferencesRequest(
    [FromServices] IUseCase<GetUserPreferencesInput, GetUserPreferencesOutput> UseCase);

public static class GetUserPreferencesController
{
    public static async Task<Ok<PreferencesResponse>> Invoke([AsParameters] GetUserPreferencesRequest request, CancellationToken ct)
    {
        var output = await request.UseCase.Execute(new GetUserPreferencesInput(), ct);
        return TypedResults.Ok(PreferencesMapping.ToResponse(output.Preferences, output.ShowOnLeaderboard));
    }
}
