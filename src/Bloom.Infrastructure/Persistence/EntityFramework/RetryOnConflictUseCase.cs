using Bloom.Application.Contracts.Ports;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Bloom.Shared.Exceptions;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Bloom.Infrastructure.Persistence.EntityFramework;

/// <summary>
/// Runs a use case again, on fresh data, when someone else saved the same row in between (#364): two foods logged at once
/// are both on the day. Only for a use case that says what changes (add, remove, set this), saves once, at its end, and
/// reaches nothing outside the database: it may run several times.
/// </summary>
public sealed class RetryOnConflictUseCase<TInput, TOutput>(IUseCase<TInput, TOutput> inner, DomainDbContext context) : IUseCase<TInput, TOutput>
{
    public Task<TOutput> Execute(TInput input, CancellationToken ct = default) =>
        ConflictRetry.Run(context, () => inner.Execute(input, ct), ct);
}

/// <inheritdoc cref="RetryOnConflictUseCase{TInput, TOutput}"/>
public sealed class RetryOnConflictUseCase<TInput>(IUseCase<TInput> inner, DomainDbContext context) : IUseCase<TInput>
{
    public Task Execute(TInput input, CancellationToken ct = default) =>
        ConflictRetry.Run(context, async () => { await inner.Execute(input, ct); return true; }, ct);
}

internal static class ConflictRetry
{
    /// <summary>Of several at once one always gets through, so this is about how many may write one row together.</summary>
    private const int MaxAttempts = 12;

    public static async Task<T> Run<T>(DomainDbContext context, Func<Task<T>> work, CancellationToken ct)
    {
        for (var attempt = 1; ; attempt++)
        {
            try
            {
                return await work();
            }
            catch (Exception e) when (attempt < MaxAttempts && IsConflict(e))
            {
                // What was read is out of date, and what was about to be saved is based on it.
                context.ChangeTracker.Clear();
                context.ClearQueuedDomainEvents();
                await Task.Delay(TimeSpan.FromMilliseconds(Random.Shared.Next(5, 20 * attempt)), ct);
            }
        }
    }

    /// <summary>A row that changed, or one that both made (the first food of a day): the second try finds it.</summary>
    private static bool IsConflict(Exception e) =>
        e is ConcurrentChangeException or DbUpdateException { InnerException: PostgresException { SqlState: PostgresErrorCodes.UniqueViolation } };
}
