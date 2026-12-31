using Bloom.Application;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Users;
using Microsoft.Extensions.DependencyInjection;

namespace Bloom.Infrastructure.Mcp;

/// <summary>
/// Now, on the clock of the person whose assistant is calling (#366): the one place tools and resources get "today" from,
/// as the server's own (UTC) day is already or still another one around midnight. The filters in <see cref="BloomMcp"/>
/// set it for each call.
/// </summary>
internal static class McpClock
{
    private static readonly AsyncLocal<DateTimeOffset?> Current = new();

    /// <summary>With the person's UTC offset.</summary>
    public static DateTimeOffset Now => Current.Value ?? throw new InvalidOperationException("McpClock is set by the filters in BloomMcp; this call passed none.");

    public static DateOnly Today => DateOnly.FromDateTime(Now.DateTime);

    /// <summary>For everything this call goes on to do.</summary>
    public static async Task<T> For<T>(IServiceProvider services, Func<ValueTask<T>> call, CancellationToken ct)
    {
        var user = await services.GetRequiredService<IUseCase<GetUserPreferencesInput, GetUserPreferencesOutput>>().Execute(new GetUserPreferencesInput(), ct);
        Current.Value = TimeZoneInfo.ConvertTime(services.GetRequiredService<TimeProvider>().GetUtcNow(), LocalDays.Zone(user.TimeZone));
        return await call();
    }
}
