using Bloom.Application.Contracts.Ports;
using Bloom.Domain.ActivitySources;

namespace Bloom.Application.ActivitySources;

public sealed record ConnectActivitySourceInput(string Source, string Code);
public sealed record ConnectActivitySourceOutput(string AccountName);

public class ConnectActivitySource(
    IUnitOfWork uow,
    ICurrentUser currentUser,
    IEnumerable<IActivitySource> sources
) : IUseCase<ConnectActivitySourceInput, ConnectActivitySourceOutput>
{
    public async Task<ConnectActivitySourceOutput> Execute(ConnectActivitySourceInput input, CancellationToken ct = default)
    {
        var account = await sources.Named(input.Source).ExchangeCode(input.Code, ct);
        var tokens = account.Tokens;

        var repo = uow.Repo<IActivitySourceConnectionRepository>();
        var existing = await repo.ByUserId(currentUser.UserId, input.Source, ct);

        if (existing.HasValue)
        {
            existing.Value.UpdateTokens(tokens.AccessToken, tokens.RefreshToken, tokens.ExpiresAt);
            await repo.Save(existing.Value);
        }
        else
        {
            var conn = ActivitySourceConnection.Create(
                currentUser.UserId, input.Source, account.ExternalAccountId,
                tokens.AccessToken, tokens.RefreshToken, tokens.ExpiresAt, account.Name);
            // Like the health sources: new activities wait in the inbox until the person says otherwise.
            conn.SetInboxRules(InboxMode.Inbox, 20, []);
            await repo.Save(conn);
        }

        await uow.Do(ct);
        return new ConnectActivitySourceOutput(account.Name);
    }
}
