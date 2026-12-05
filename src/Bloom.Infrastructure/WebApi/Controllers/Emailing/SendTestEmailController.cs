using Bloom.Application.Contracts.Ports;
using Bloom.Application.Emailing;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Emailing;

public sealed record SendTestEmailRequest(
    [FromServices] IUseCase<SendTestEmailInput, SendTestEmailOutput> UseCase
);

public sealed record SendTestEmailResponse(string Recipient);

public static class SendTestEmailController
{
    public static async Task<Ok<SendTestEmailResponse>> Invoke(
        [AsParameters] SendTestEmailRequest request,
        CancellationToken ct)
    {
        var output = await request.UseCase.Execute(new SendTestEmailInput(), ct);
        return TypedResults.Ok(new SendTestEmailResponse(output.Recipient));
    }
}
