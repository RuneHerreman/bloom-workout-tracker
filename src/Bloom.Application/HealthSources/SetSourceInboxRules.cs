using Bloom.Application.Contracts.Ports;
using Bloom.Domain.ActivitySources;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.HealthSources;

public sealed record SetSourceInboxRulesInput(string Source, InboxMode Mode, int MinMinutes, IReadOnlyList<string> Categories);
public sealed record SetSourceInboxRulesOutput;

/// <summary>What happens to the workouts a connected app reports: wait in the inbox, log the ones matching rules, or not fetch them.</summary>
public class SetSourceInboxRules(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<SetSourceInboxRulesInput, SetSourceInboxRulesOutput>
{
    public async Task<SetSourceInboxRulesOutput> Execute(SetSourceInboxRulesInput input, CancellationToken ct = default)
    {
        var repo = uow.Repo<IActivitySourceConnectionRepository>();
        var conn = await repo.ByUserId(currentUser.UserId, input.Source, ct);
        if (!conn.HasValue) throw new HealthSourceNotConnectedException("That app is not connected.");

        conn.Value.SetInboxRules(input.Mode, input.MinMinutes, input.Categories);
        await repo.Save(conn.Value);
        await uow.Do(ct);
        return new SetSourceInboxRulesOutput();
    }
}
