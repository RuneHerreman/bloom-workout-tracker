using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Health;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Health;

/// <summary>A record of an ingest batch that wasn't stored: its position in the array, its external id (if any) and why.</summary>
public sealed record HealthIngestFailure(int Index, string? ExternalId, string Reason);

/// <param name="Created">Records that were new.</param>
/// <param name="Updated">Records that replaced an earlier one with the same key (a re-post, or a repeat within the batch).</param>
/// <param name="Skipped">Records kept out because a value you entered yourself wins (body log only).</param>
/// <param name="Failures">Records that were rejected; the rest of the batch is stored anyway.</param>
public sealed record HealthIngestOutput(int Created, int Updated, int Skipped, IReadOnlyList<HealthIngestFailure> Failures);

public static class HealthIngestLimits
{
    /// <summary>Records per request; a few years of daily data fit in one call.</summary>
    public const int MaxRecords = 1000;
}

/// <summary>
/// The batch upsert behind every ingest use case: idempotent on (source, external id), one bad record never sinks
/// the batch, one save for all of it.
/// </summary>
internal static class HealthIngest
{
    public const int MaxRecords = HealthIngestLimits.MaxRecords;

    /// <summary>Clients send their local date, which can be a day ahead of UTC.</summary>
    public static DateOnly LatestAllowedDate() => DateOnly.FromDateTime(DateTime.UtcNow).AddDays(1);
    public static readonly DateOnly EarliestAllowedDate = new(1900, 1, 1);

    public static void EnsureBatchSize(int count)
    {
        if (count > MaxRecords)
            throw new InvalidHealthRecordException($"A batch can hold at most {MaxRecords} records.");
    }

    /// <summary>Health data is a module; when it's off Bloom takes nothing in (and deletes nothing).</summary>
    public static async Task EnsureHealthDataOn(IUnitOfWork uow, UserId userId)
    {
        var user = await uow.Repo<IUserRepository>().ById(userId);
        if (!user.HasValue)
            throw new UserNotFoundException($"User not found | Id: {userId.Value}");
        if (!user.Value.Preferences.HealthDataModule)
            throw new HealthDataOffException("Health data is turned off in Settings → Modules. Turn it on to send data to Bloom.");
    }

    /// <summary>
    /// The source a client names, case-insensitive; none means <see cref="HealthDataSource.Ingest"/>.
    /// <see cref="HealthDataSource.Manual"/> is what you type into Bloom yourself, so a client can't claim it.
    /// </summary>
    public static HealthDataSource ParseSource(string? source)
    {
        if (string.IsNullOrWhiteSpace(source)) return HealthDataSource.Ingest;
        var name = source.Trim();
        if (!name.All(char.IsLetter) || !Enum.TryParse<HealthDataSource>(name, ignoreCase: true, out var parsed))
            throw new InvalidHealthRecordException($"Unknown source '{name}'. Use one of {string.Join(", ", AllowedSources)}.");
        if (parsed == HealthDataSource.Manual)
            throw new InvalidHealthRecordException("Source 'Manual' is for values entered in Bloom itself.");
        return parsed;
    }

    public static IEnumerable<string> AllowedSources =>
        Enum.GetNames<HealthDataSource>().Where(n => n != nameof(HealthDataSource.Manual));

    public static void ValidateDate(DateOnly date)
    {
        if (date > LatestAllowedDate())
            throw new InvalidHealthRecordException("The date can't be in the future.");
        if (date < EarliestAllowedDate)
            throw new InvalidHealthRecordException("The date is too far in the past.");
    }

    /// <summary>How to store one kind of record.</summary>
    /// <param name="Existing">The stored aggregates of one source with any of these external ids.</param>
    /// <param name="Build">
    /// A new aggregate from a record, validating it. Always called, also for a record that updates an existing one,
    /// so an invalid record is rejected before it touches a stored aggregate.
    /// </param>
    /// <param name="Update">Copy a validated record onto the stored aggregate.</param>
    public sealed record Store<TRecord, TAggregate>(
        Func<HealthDataSource, IReadOnlyCollection<string>, Task<IReadOnlyList<TAggregate>>> Existing,
        Func<TAggregate, string> ExternalIdOf,
        Func<TRecord, HealthDataSource, string, TAggregate> Build,
        Action<TAggregate, TRecord> Update,
        Func<TAggregate, Task> Save
    );

    public static async Task<HealthIngestOutput> Upsert<TRecord, TAggregate>(
        IReadOnlyList<TRecord> records,
        Func<TRecord, string?> sourceOf,
        Func<TRecord, string?> externalIdOf,
        Store<TRecord, TAggregate> store
    ) where TAggregate : class
    {
        EnsureBatchSize(records.Count);
        var failures = new List<HealthIngestFailure>();

        // Keys first, so existing records can be loaded per source in one query each.
        var keyed = new List<(int Index, TRecord Record, HealthDataSource Source, string ExternalId)>();
        for (var i = 0; i < records.Count; i++)
        {
            var externalId = externalIdOf(records[i])?.Trim();
            try
            {
                if (string.IsNullOrEmpty(externalId))
                    throw new InvalidHealthRecordException("externalId is required.");
                keyed.Add((i, records[i], ParseSource(sourceOf(records[i])), externalId));
            }
            catch (InvalidHealthRecordException ex)
            {
                failures.Add(new HealthIngestFailure(i, externalId, ex.Message));
            }
        }

        var known = new Dictionary<(HealthDataSource, string), TAggregate>();
        foreach (var group in keyed.GroupBy(k => k.Source))
        {
            var ids = group.Select(k => k.ExternalId).Distinct().ToList();
            foreach (var aggregate in await store.Existing(group.Key, ids))
                known[(group.Key, store.ExternalIdOf(aggregate))] = aggregate;
        }

        var created = 0;
        var updated = 0;
        foreach (var (index, record, source, externalId) in keyed)
        {
            try
            {
                var fresh = store.Build(record, source, externalId);
                if (known.TryGetValue((source, externalId), out var existing))
                {
                    store.Update(existing, record);
                    await store.Save(existing);
                    updated++;
                }
                else
                {
                    known[(source, externalId)] = fresh;
                    await store.Save(fresh);
                    created++;
                }
            }
            // The domain rejects impossible values with ArgumentException; our own checks throw BloomGeneralException.
            catch (Exception ex) when (ex is ArgumentException or BloomGeneralException)
            {
                failures.Add(new HealthIngestFailure(index, externalId, ex.Message));
            }
        }

        return new HealthIngestOutput(created, updated, 0, [.. failures.OrderBy(f => f.Index)]);
    }
}
