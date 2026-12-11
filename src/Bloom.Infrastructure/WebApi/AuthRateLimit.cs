using System.Globalization;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Bloom.Infrastructure.WebApi;

/// <summary>
/// Limits signing in, signing up and resetting a password per client address (tries per account are
/// <c>IAttemptLimit</c>'s), and answers what's over any limit with a 429 that says when to retry.
/// </summary>
public static class AuthRateLimit
{
    public const string PolicyName = "auth";
    public const int PermitsPerMinute = 10;

    /// <summary>Per client address, so one client hammering the login can't lock everyone else out.</summary>
    public static RateLimiterOptions AddAuthPolicy(this RateLimiterOptions options)
    {
        options.AddPolicy(PolicyName, context =>
            RateLimitPartition.GetSlidingWindowLimiter(
                context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                _ => new SlidingWindowRateLimiterOptions
                {
                    PermitLimit = PermitsPerMinute,
                    Window = TimeSpan.FromMinutes(1),
                    SegmentsPerWindow = 6,
                    QueueProcessingOrder = QueueProcessingOrder.OldestFirst,
                    QueueLimit = 0
                }));
        options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
        options.OnRejected = async (context, ct) => await WriteTooMany(
            context.HttpContext,
            context.Lease.TryGetMetadata(MetadataName.RetryAfter, out var retryAfter) ? retryAfter : TimeSpan.FromMinutes(1),
            ct);
        return options;
    }

    public static Task WriteTooMany(HttpContext http, TimeSpan retryAfter, CancellationToken ct)
    {
        var seconds = Math.Max(1, (int)Math.Ceiling(retryAfter.TotalSeconds));
        var minutes = (seconds + 59) / 60;
        http.Response.StatusCode = StatusCodes.Status429TooManyRequests;
        http.Response.Headers.RetryAfter = seconds.ToString(CultureInfo.InvariantCulture);
        return http.Response.WriteAsJsonAsync(new ProblemDetails
        {
            Status = StatusCodes.Status429TooManyRequests,
            Title = "Too Many Requests",
            Detail = $"Too many attempts. Try again in {(minutes == 1 ? "a minute" : $"{minutes} minutes")}."
        }, ct);
    }
}
