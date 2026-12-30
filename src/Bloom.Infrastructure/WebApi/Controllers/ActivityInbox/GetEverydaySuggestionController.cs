using Bloom.Application.ActivitySources;
using Bloom.Application.Contracts.Ports;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.ActivityInbox;

public sealed record GetEverydaySuggestionRequest([FromServices] IUseCase<GetEverydaySuggestionInput, GetEverydaySuggestionOutput> UseCase);

public static class GetEverydaySuggestionController
{
    public static async Task<Ok<GetEverydaySuggestionOutput>> Invoke([AsParameters] GetEverydaySuggestionRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new GetEverydaySuggestionInput(), ct));
}
