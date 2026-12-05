using Bloom.Application.Contracts.Ports;
using Bloom.Infrastructure.Scheduling;
using Microsoft.Extensions.DependencyInjection;

namespace UnitTests.Infrastructure.Scheduling;

public sealed class ScheduledJobHostTests
{
    private sealed class ManualTime(DateTimeOffset now) : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = now;
        public override DateTimeOffset GetUtcNow() => Now;
    }

    private sealed class EveryHourJob(string name, Action? onRun = null) : IScheduledJob
    {
        public int Runs { get; private set; }
        public string Name { get; } = name;

        public DateTimeOffset? NextRunAfter(DateTimeOffset after) =>
            new DateTimeOffset(after.Year, after.Month, after.Day, after.Hour, 0, 0, TimeSpan.Zero).AddHours(1);

        public Task Run(CancellationToken ct)
        {
            Runs++;
            onRun?.Invoke();
            return Task.CompletedTask;
        }
    }

    private static (ScheduledJobHost Host, ManualTime Time, TestLogger<ScheduledJobHost> Log) Build(params IScheduledJob[] jobs)
    {
        var services = new ServiceCollection();
        foreach (var job in jobs) services.AddSingleton(job);
        var time = new ManualTime(new DateTimeOffset(2026, 1, 1, 10, 30, 0, TimeSpan.Zero));
        var log = new TestLogger<ScheduledJobHost>();
        return (new ScheduledJobHost(services.BuildServiceProvider().GetRequiredService<IServiceScopeFactory>(), time, log), time, log);
    }

    [Fact]
    public async Task A_job_runs_when_its_next_occurrence_has_passed_and_not_before()
    {
        var job = new EveryHourJob("hourly");
        var (host, time, _) = Build(job);

        await host.RunDueJobs(CancellationToken.None);
        Assert.Equal(0, job.Runs);

        time.Now = time.Now.AddMinutes(31);
        await host.RunDueJobs(CancellationToken.None);
        Assert.Equal(1, job.Runs);

        await host.RunDueJobs(CancellationToken.None);
        Assert.Equal(1, job.Runs);

        time.Now = time.Now.AddHours(1);
        await host.RunDueJobs(CancellationToken.None);
        Assert.Equal(2, job.Runs);
    }

    [Fact]
    public async Task A_failing_job_is_logged_and_does_not_stop_the_others()
    {
        var bad = new EveryHourJob("bad", () => throw new InvalidOperationException("boom"));
        var good = new EveryHourJob("good");
        var (host, time, log) = Build(bad, good);

        await host.RunDueJobs(CancellationToken.None);
        time.Now = time.Now.AddHours(1);
        await host.RunDueJobs(CancellationToken.None);

        Assert.Equal(1, bad.Runs);
        Assert.Equal(1, good.Runs);
        Assert.Contains(log.LoggedMessages, m => m.Contains("bad") && m.Contains("failed"));
    }
}
