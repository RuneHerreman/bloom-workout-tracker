using Bloom.Infrastructure.Webhooks;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace Bloom.Infrastructure.WebApi;

public static class WebhookRequestLogging
{
    /// <summary>
    /// Logs one line per request under /webhooks: method, path and status. Never the query string
    /// (it carries Strava's verify token) or the body.
    /// </summary>
    public static IApplicationBuilder UseWebhookRequestLogging(this IApplicationBuilder app) =>
        app.Use(async (context, next) =>
        {
            if (!context.Request.Path.StartsWithSegments(WebhookOptions.PathPrefix))
            {
                await next();
                return;
            }

            var logger = context.RequestServices.GetRequiredService<ILoggerFactory>().CreateLogger("Bloom.Webhooks");
            try
            {
                await next();
            }
            finally
            {
                logger.LogInformation("Webhook {Method} {Path} -> {Status}",
                    context.Request.Method, context.Request.Path.Value, context.Response.StatusCode);
            }
        });
}
