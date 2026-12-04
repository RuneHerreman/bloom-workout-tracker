using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.RateLimiting;

namespace Bloom.Infrastructure.WebApi;

public static class WebhookRateLimit
{
    public const string PolicyName = "webhooks";
    public const int PermitsPerMinute = 60;

    /// <summary>Fixed window per client IP: the endpoints are public and anonymous, so a flood is cut off with 429.</summary>
    public static RateLimiterOptions AddWebhookPolicy(this RateLimiterOptions options, int permitsPerMinute = PermitsPerMinute) =>
        options.AddPolicy(PolicyName, context =>
            RateLimitPartition.GetFixedWindowLimiter(
                context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                _ => new FixedWindowRateLimiterOptions
                {
                    PermitLimit = permitsPerMinute,
                    Window = TimeSpan.FromMinutes(1),
                    QueueLimit = 0,
                }));
}
