using Bloom.Application.Contracts.Ports;
using Bloom.Domain.ActivitySources;
using Bloom.Domain.Users;

namespace Bloom.Application.ActivitySources;

public sealed record ConnectActivitySourceInput(string Source, string Code);
/// <param name="MissingPermissions">The person didn't allow reading activities, so nothing was connected.</param>
public sealed record ConnectActivitySourceOutput(string AccountName, bool MissingPermissions = false);

public class ConnectActivitySource(
    IUnitOfWork uow,
    ICurrentUser currentUser,
    IEnumerable<IActivitySource> sources
) : IUseCase<ConnectActivitySourceInput, ConnectActivitySourceOutput>
{
    public async Task<ConnectActivitySourceOutput> Execute(ConnectActivitySourceInput input, CancellationToken ct = default)
    {
        var account = await sources.Named(input.Source).ExchangeCode(input.Code, ct);
        if (account.MissingPermissions) return new ConnectActivitySourceOutput(account.Name, MissingPermissions: true);

        await Store(uow, currentUser.UserId, input.Source, account, ct);
        return new ConnectActivitySourceOutput(account.Name);
    }

    /// <summary>Saves the connection; one that was there keeps its rules and gets the new access.</summary>
    internal static async Task Store(IUnitOfWork uow, UserId userId, string source, SourceAccount account, CancellationToken ct)
    {
        var tokens = account.Tokens;
        var repo = uow.Repo<IActivitySourceConnectionRepository>();
        var existing = await repo.ByUserId(userId, source, ct);

        if (existing.HasValue)
        {
            existing.Value.Reconnect(account.ExternalAccountId, account.Name, tokens.AccessToken, tokens.RefreshToken, tokens.ExpiresAt);
            await repo.Save(existing.Value);
        }
        else
        {
            var conn = ActivitySourceConnection.Create(
                userId, source, account.ExternalAccountId,
                tokens.AccessToken, tokens.RefreshToken, tokens.ExpiresAt, account.Name);
            await repo.Save(conn);
        }

        await uow.Do(ct);
    }
}
