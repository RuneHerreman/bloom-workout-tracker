namespace Bloom.Application.Contracts.Ports;

/// <summary>
/// Work that runs on a schedule (a weekly recap, a yearly review). Register an implementation as a scoped
/// <see cref="IScheduledJob"/> in the composition root and the scheduler in Infrastructure runs it, in its own DI
/// scope, whenever it is due. A job that throws is logged and tried again at its next occurrence.
/// </summary>
public interface IScheduledJob
{
    /// <summary>Stable name for logs; also the key that remembers when the job is due next.</summary>
    string Name { get; }

    /// <summary>
    /// The first moment strictly after <paramref name="after"/> this job should run, or null when it never runs again.
    /// Pure calculation: no I/O.
    /// </summary>
    DateTimeOffset? NextRunAfter(DateTimeOffset after);

    Task Run(CancellationToken ct);
}
