using Bloom.Application.Contracts.Ports;
using Bloom.Domain.ActivitySources;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.GoogleHealth;

public sealed record ConnectGoogleHealthInput(string Code);

public enum ConnectGoogleHealthOutcome
{
    Connected,
    /// <summary>The person unticked one of the read scopes on Google's consent screen; nothing was stored.</summary>
    MissingScope,
    /// <summary>Connected, but the first import failed (Google refused a request); "Sync now" or the daily sync retries it.</summary>
    ImportFailed,
}

/// <param name="Imported">What the first 90 days brought in (nothing when the health data module is off).</param>
public sealed record ConnectGoogleHealthOutput(ConnectGoogleHealthOutcome Outcome, GoogleHealthImportResult Imported);

/// <summary>
/// Finishes the OAuth flow: stores the tokens and Google Health user id, subscribes to webhook notifications
/// and imports the last 90 days of steps, sleep, resting heart rate and HRV.
/// </summary>
public class ConnectGoogleHealth(
    IUnitOfWork uow,
    ICurrentUser currentUser,
    IGoogleHealthClient client,
    GoogleHealthImportService importService,
    ILogger<ConnectGoogleHealth> logger
) : IUseCase<ConnectGoogleHealthInput, ConnectGoogleHealthOutput>
{
    public async Task<ConnectGoogleHealthOutput> Execute(ConnectGoogleHealthInput input, CancellationToken ct = default)
    {
        var tokens = await client.ExchangeCode(input.Code, ct);
        if (client.RequiredScopes.Except(tokens.GrantedScopes).Any())
        {
            logger.LogInformation("Google Health connect refused: missing scopes | User: {UserId}", currentUser.UserId);
            return new ConnectGoogleHealthOutput(ConnectGoogleHealthOutcome.MissingScope, GoogleHealthImportResult.None);
        }

        var healthUserId = await client.GetHealthUserId(tokens.AccessToken, ct);
        var repo = uow.Repo<IActivitySourceConnectionRepository>();
        var existing = await repo.ByUserId(currentUser.UserId, GoogleHealthSource.Name, ct);

        ActivitySourceConnection conn;
        if (existing.HasValue)
        {
            conn = existing.Value;
            conn.UpdateTokens(tokens.AccessToken, tokens.RefreshToken, tokens.ExpiresAt);
        }
        else
        {
            // A first consent always carries a refresh token (the adapter asks for offline access).
            conn = ActivitySourceConnection.Create(currentUser.UserId, GoogleHealthSource.Name, healthUserId, tokens.AccessToken,
                tokens.RefreshToken ?? throw new InvalidOperationException("Google sent no refresh token."), tokens.ExpiresAt, GoogleHealthSource.AccountName);
            // Workouts from a watch wait for a decision by default; Strava's activities are logged straight away.
            conn.SetInboxRules(InboxMode.Inbox, 20, []);
            conn.ReviewOverlaps(true);
        }

        conn.SetSubscription(await client.Subscribe(healthUserId, GoogleHealthAccess.SubscriptionId(currentUser.UserId), ct));
        await repo.Save(conn);
        await uow.Do(ct);

        var imported = GoogleHealthImportResult.None;
        if (await GoogleHealthAccess.HealthDataOn(uow, currentUser.UserId))
        {
            var today = GoogleHealthAccess.Today();
            try
            {
                imported = await importService.Import(conn, today.AddDays(-GoogleHealthImportService.BackfillDays), today, GoogleHealthData.All, uow, ct);
            }
            catch (GoogleHealthApiException ex)
            {
                // The connection is saved; without a sync mark the next sync backfills the whole window again.
                logger.LogWarning(ex, "Google Health backfill failed after connecting | User: {UserId}", currentUser.UserId);
                return new ConnectGoogleHealthOutput(ConnectGoogleHealthOutcome.ImportFailed, GoogleHealthImportResult.None);
            }
            conn.MarkHealthSynced(DateTime.UtcNow);
            await repo.Save(conn);
            await uow.Do(ct);
        }

        logger.LogInformation("Google Health connected | User: {UserId} - Webhooks: {Webhooks}", currentUser.UserId, conn.SubscriptionId is not null);
        return new ConnectGoogleHealthOutput(ConnectGoogleHealthOutcome.Connected, imported);
    }
}
