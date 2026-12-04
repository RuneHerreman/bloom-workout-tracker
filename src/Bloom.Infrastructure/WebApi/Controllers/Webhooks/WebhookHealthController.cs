using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Bloom.Infrastructure.WebApi.Controllers.Webhooks;

/// <summary>Anonymous liveness probe for the public ingress: proves /webhooks is reachable from outside.</summary>
public static class WebhookHealthController
{
    public static Ok<string> Invoke() => TypedResults.Ok("ok");
}
