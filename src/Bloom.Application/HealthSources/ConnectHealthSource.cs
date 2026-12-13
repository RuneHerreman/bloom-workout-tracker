using Bloom.Application.Contracts.Ports;
using Bloom.Domain.ActivitySources;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.HealthSources;

public sealed record ConnectHealthSourceInput(string Source, string Code);

public enum ConnectHealthSourceOutcome
{
    Connected,
    /// <summary>The person unticked a permission on the source's consent screen; nothing was stored.</summary>
    MissingScope,
}

public sealed record ConnectHealthSourceOutput(ConnectHealthSourceOutcome Outcome);

/// <summary>
/// Finishes the OAuth flow for a health source: stores the tokens and the person's account id, subscribes to webhook
/// notifications and queues the import of all its steps, sleep, heart metrics and weight. Its workouts wait in the inbox
/// until the person's rules say otherwise.
/// </summary>
public class ConnectHealthSource(
    IUnitOfWork uow,
    ICurrentUser currentUser,
    IEnumerable<IHealthDataSource> sources,
    IHealthChangeInbox inbox,
    ILogger<ConnectHealthSource> logger
) : IUseCase<ConnectHealthSourceInput, ConnectHealthSourceOutput>
{
    public async Task<ConnectHealthSourceOutput> Execute(ConnectHealthSourceInput input, CancellationToken ct = default)
    {
        var source = sources.Named(input.Source);
        var account = await source.ExchangeCode(input.Code, ct);
        if (account.MissingPermissions)
        {
            logger.LogInformation("{Source} connect refused: missing permissions | User: {UserId}", source.Name, currentUser.UserId);
            return new ConnectHealthSourceOutput(ConnectHealthSourceOutcome.MissingScope);
        }

        var repo = uow.Repo<IActivitySourceConnectionRepository>();
        var existing = await repo.ByUserId(currentUser.UserId, source.Name, ct);

        ActivitySourceConnection conn;
        if (existing.HasValue)
        {
            conn = existing.Value;
            conn.UpdateTokens(account.Tokens.AccessToken, account.Tokens.RefreshToken, account.Tokens.ExpiresAt);
        }
        else
        {
            conn = ActivitySourceConnection.Create(currentUser.UserId, source.Name, account.ExternalAccountId, account.Tokens.AccessToken,
                account.Tokens.RefreshToken, account.Tokens.ExpiresAt, source.DisplayName);
            // Workouts from a watch wait for a decision by default, and wait when they overlap one the person logged.
            conn.SetInboxRules(InboxMode.Inbox, 20, []);
            conn.ReviewOverlaps(true);
        }

        conn.SetSubscription(await source.Subscribe(account.ExternalAccountId, HealthAccess.SubscriptionId(currentUser.UserId), ct));
        await repo.Save(conn);
        await uow.Do(ct);

        if (await HealthAccess.HealthDataOn(uow, currentUser.UserId)) inbox.Enqueue(HealthSync.Backfill(conn));

        logger.LogInformation("{Source} connected | User: {UserId} - Webhooks: {Webhooks}", source.Name, currentUser.UserId, conn.SubscriptionId is not null);
        return new ConnectHealthSourceOutput(ConnectHealthSourceOutcome.Connected);
    }
}
