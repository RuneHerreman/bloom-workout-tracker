using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Reviews;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Users;

public sealed record UnsubscribeFromRecapEmailsRequest(
    [FromBody] UnsubscribeFromRecapEmailsBody Body,
    [FromServices] IUseCase<UnsubscribeFromRecapEmailsInput, UnsubscribeFromRecapEmailsOutput> UseCase
);

public sealed record UnsubscribeFromRecapEmailsBody(
    [Required, MaxLength(1024)] string Token
);

public static class UnsubscribeFromRecapEmailsController
{
    public static async Task<NoContent> Invoke([AsParameters] UnsubscribeFromRecapEmailsRequest request, CancellationToken ct)
    {
        await request.UseCase.Execute(new UnsubscribeFromRecapEmailsInput(request.Body.Token), ct);
        return TypedResults.NoContent();
    }
}
