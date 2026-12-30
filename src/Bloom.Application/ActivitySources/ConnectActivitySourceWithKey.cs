using Bloom.Application.Contracts.Ports;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.ActivitySources;

public sealed record ConnectActivitySourceWithKeyInput(string Source, string ApiKey);
public sealed record ConnectActivitySourceWithKeyOutput(string AccountName);

/// <summary>Connects a source with the person's own API key instead of its consent screen. The key is tried first; a refused one stores nothing.</summary>
public class ConnectActivitySourceWithKey(
    IUnitOfWork uow,
    ICurrentUser currentUser,
    IEnumerable<IActivitySource> sources
) : IUseCase<ConnectActivitySourceWithKeyInput, ConnectActivitySourceWithKeyOutput>
{
    public async Task<ConnectActivitySourceWithKeyOutput> Execute(ConnectActivitySourceWithKeyInput input, CancellationToken ct = default)
    {
        var source = sources.Named(input.Source);
        var account = await source.AccountForKey(input.ApiKey.Trim(), ct)
            ?? throw new ActivitySourceKeyRefusedException($"{source.DisplayName} didn't accept that key.");

        await ConnectActivitySource.Store(uow, currentUser.UserId, input.Source, account, ct);
        return new ConnectActivitySourceWithKeyOutput(account.Name);
    }
}
