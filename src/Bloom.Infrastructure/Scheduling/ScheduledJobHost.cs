using Bloom.Application.Contracts.Ports;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Bloom.Infrastructure.Scheduling;

/// <summary>
/// Runs every registered <see cref="IScheduledJob"/> when it is due. Wakes up once a minute and runs the
/// jobs whose next occurrence has passed, each in its own DI scope; a job that throws is logged and waits for its next occurrence.
/// Due times live in memory: after a restart each job's next occurrence is calculated from the start time, so a
/// job must make its own work idempotent (check what it already sent) instead of relying on the host to remember.
/// </summary>
public sealed class ScheduledJobHost(
    IServiceScopeFactory scopes,
    TimeProvider time,
    ILogger<ScheduledJobHost> logger
) : BackgroundService
{
    public static readonly TimeSpan Tick = TimeSpan.FromMinutes(1);

    private readonly Dictionary<string, DateTimeOffset?> _nextRun = [];

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await RunDueJobs(stoppingToken);
                await Task.Delay(Tick, time, stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception ex)
            {
                logger.LogError(ex, "Scheduled job host iteration failed");
                try { await Task.Delay(Tick, time, stoppingToken); }
                catch (OperationCanceledException) { return; }
            }
        }
    }

    /// <summary>One pass: run what is due now. Public so tests can drive it with a fake clock.</summary>
    public async Task RunDueJobs(CancellationToken ct)
    {
        // Which jobs there are and when they are due. Each runs in a scope of its own, so what one fails to save doesn't fail the next.
        await using var scope = scopes.CreateAsyncScope();
        foreach (var job in scope.ServiceProvider.GetServices<IScheduledJob>())
        {
            ct.ThrowIfCancellationRequested();
            var now = time.GetUtcNow();

            if (!_nextRun.TryGetValue(job.Name, out var due))
            {
                due = job.NextRunAfter(now);
                _nextRun[job.Name] = due;
            }

            if (due is null || due > now) continue;

            try
            {
                await using var own = scopes.CreateAsyncScope();
                await own.ServiceProvider.GetServices<IScheduledJob>().Single(j => j.Name == job.Name).Run(ct);
            }
            catch (OperationCanceledException) when (ct.IsCancellationRequested)
            {
                throw;
            }
            catch (Exception ex)
            {
                logger.LogError(ex, "Scheduled job {Job} failed; it runs again at its next occurrence", job.Name);
            }

            _nextRun[job.Name] = job.NextRunAfter(time.GetUtcNow());
        }
    }
}
