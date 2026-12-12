using Bloom.Application.Contracts.Ports;
using Bloom.Domain.ActivitySources;
using Bloom.Domain.Body;
using Bloom.Domain.Health;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.GoogleHealth;

/// <param name="DeleteData">Also remove everything that came from Google Health; by default it stays.</param>
public sealed record DisconnectGoogleHealthInput(bool DeleteData = false);

public sealed record DisconnectGoogleHealthOutput(int DeletedRecords);

/// <summary>Removes the webhook subscription and the stored tokens. Imported data stays unless asked to delete it.</summary>
public class DisconnectGoogleHealth(
    IUnitOfWork uow,
    ICurrentUser currentUser,
    IGoogleHealthClient client,
    ILogger<DisconnectGoogleHealth> logger
) : IUseCase<DisconnectGoogleHealthInput, DisconnectGoogleHealthOutput>
{
    public async Task<DisconnectGoogleHealthOutput> Execute(DisconnectGoogleHealthInput input, CancellationToken ct = default)
    {
        var repo = uow.Repo<IActivitySourceConnectionRepository>();
        var conn = await repo.ByUserId(currentUser.UserId, GoogleHealthSource.Name, ct);
        if (!conn.HasValue) throw new GoogleHealthConnectionNotFoundException("Google Health is not connected.");

        if (conn.Value.SubscriptionId is { } subscriptionId)
        {
            try
            {
                await client.Unsubscribe(subscriptionId, ct);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                // Still disconnect: without tokens a leftover subscription's notifications are ignored.
                logger.LogWarning(ex, "Could not remove Google Health subscription {SubscriptionId}", subscriptionId);
            }
        }

        await repo.Remove(conn.Value);

        var deleted = 0;
        if (input.DeleteData)
        {
            var userId = currentUser.UserId;
            const HealthDataSource source = HealthDataSource.GoogleHealth;
            var activity = uow.Repo<IDailyActivityRepository>();
            foreach (var a in await activity.BySource(userId, source, ct)) { await activity.Remove(a); deleted++; }
            var sleep = uow.Repo<ISleepSessionRepository>();
            foreach (var s in await sleep.BySource(userId, source, ct)) { await sleep.Remove(s); deleted++; }
            var body = uow.Repo<IBodyMeasurementRepository>();
            foreach (var b in (await body.ForUser(userId, ct: ct)).Where(b => b.Source == BodyMeasurementSource.GoogleHealth)) { await body.Remove(b); deleted++; }
            var days = uow.Repo<IHeartRateDayRepository>();
            foreach (var d in await days.BySource(userId, source, ct)) { await days.Remove(d); deleted++; }
            var inbox = uow.Repo<Bloom.Domain.ActivitySources.IInboxActivityRepository>();
            foreach (var i in await inbox.BySource(userId, ImportGoogleExercises.Source, ct)) { await inbox.Remove(i); deleted++; }
            var heart = uow.Repo<IHeartMetricsRepository>();
            foreach (var h in await heart.BySource(userId, source, ct)) { await heart.Remove(h); deleted++; }
        }

        await uow.Do(ct);
        logger.LogInformation("Google Health disconnected | User: {UserId} - Deleted records: {Deleted}", currentUser.UserId, deleted);
        return new DisconnectGoogleHealthOutput(deleted);
    }
}
