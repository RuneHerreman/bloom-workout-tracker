using Bloom.Application.Contracts.Ports;
using Bloom.Domain.ActivitySources;
using Bloom.Domain.Body;
using Bloom.Domain.Health;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.HealthSources;

/// <param name="DeleteData">Also remove everything that came from the source; by default it stays.</param>
public sealed record DisconnectHealthSourceInput(string Source, bool DeleteData = false);

public sealed record DisconnectHealthSourceOutput(int DeletedRecords);

/// <summary>Removes the webhook subscription and the stored tokens. Imported data stays unless asked to delete it.</summary>
public class DisconnectHealthSource(
    IUnitOfWork uow,
    ICurrentUser currentUser,
    IEnumerable<IHealthDataSource> sources,
    ILogger<DisconnectHealthSource> logger
) : IUseCase<DisconnectHealthSourceInput, DisconnectHealthSourceOutput>
{
    public async Task<DisconnectHealthSourceOutput> Execute(DisconnectHealthSourceInput input, CancellationToken ct = default)
    {
        var source = sources.Named(input.Source);
        var repo = uow.Repo<IActivitySourceConnectionRepository>();
        var conn = await repo.ByUserId(currentUser.UserId, source.Name, ct);
        if (!conn.HasValue) throw new HealthSourceNotConnectedException($"{source.DisplayName} is not connected.");

        if (conn.Value.SubscriptionId is { } subscriptionId)
        {
            try
            {
                await source.Unsubscribe(subscriptionId, ct);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                // Still disconnect: without tokens a leftover subscription's notifications are ignored.
                logger.LogWarning(ex, "Could not remove {Source} subscription {SubscriptionId}", source.Name, subscriptionId);
            }
        }

        await repo.Remove(conn.Value);

        var deleted = 0;
        if (input.DeleteData)
        {
            var userId = currentUser.UserId;
            var origin = source.Origin;
            var activity = uow.Repo<IDailyActivityRepository>();
            foreach (var a in await activity.BySource(userId, origin, ct)) { await activity.Remove(a); deleted++; }
            var sleep = uow.Repo<ISleepSessionRepository>();
            foreach (var s in await sleep.BySource(userId, origin, ct)) { await sleep.Remove(s); deleted++; }
            var body = uow.Repo<IBodyMeasurementRepository>();
            foreach (var b in (await body.ForUser(userId, ct: ct)).Where(b => b.Source == origin.BodyOrigin())) { await body.Remove(b); deleted++; }
            var days = uow.Repo<IHeartRateDayRepository>();
            foreach (var d in await days.BySource(userId, origin, ct)) { await days.Remove(d); deleted++; }
            var inbox = uow.Repo<Bloom.Domain.ActivitySources.IInboxActivityRepository>();
            foreach (var i in await inbox.BySource(userId, source.Name, ct)) { await inbox.Remove(i); deleted++; }
            var heart = uow.Repo<IHeartMetricsRepository>();
            foreach (var h in await heart.BySource(userId, origin, ct)) { await heart.Remove(h); deleted++; }
        }

        await uow.Do(ct);
        logger.LogInformation("{Source} disconnected | User: {UserId} - Deleted records: {Deleted}", source.Name, currentUser.UserId, deleted);
        return new DisconnectHealthSourceOutput(deleted);
    }
}
