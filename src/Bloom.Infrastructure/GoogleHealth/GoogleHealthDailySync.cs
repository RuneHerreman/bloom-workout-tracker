using Bloom.Application.Contracts.Ports;
using Bloom.Application.HealthSources;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Bloom.Infrastructure.GoogleHealth;

/// <summary>Runs <see cref="SyncAllHealthSources"/> once a day at <see cref="GoogleHealthOptions.DailySyncHourUtc"/>.</summary>
public sealed class GoogleHealthDailySync(
    IServiceScopeFactory scopes,
    IOptions<GoogleHealthOptions> options,
    TimeProvider time,
    ILogger<GoogleHealthDailySync> logger
) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await Task.Delay(UntilNextRun(time.GetUtcNow(), options.Value.DailySyncHourUtc), time, stoppingToken);
                await using var scope = scopes.CreateAsyncScope();
                await scope.ServiceProvider
                    .GetRequiredService<IUseCase<SyncAllHealthSourcesInput, SyncAllHealthSourcesOutput>>()
                    .Execute(new SyncAllHealthSourcesInput(), stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception ex)
            {
                logger.LogError(ex, "Daily Google Health sync failed");
            }
        }
    }

    /// <summary>Time until the next occurrence of the hour (UTC); a run that is due now waits a full day.</summary>
    public static TimeSpan UntilNextRun(DateTimeOffset now, int hourUtc)
    {
        var next = new DateTimeOffset(now.Year, now.Month, now.Day, Math.Clamp(hourUtc, 0, 23), 0, 0, TimeSpan.Zero);
        if (next <= now) next = next.AddDays(1);
        return next - now;
    }
}
