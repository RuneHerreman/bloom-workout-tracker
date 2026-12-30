using Bloom.Application.ActivitySources;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.ActivitySources;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.HealthSources;

/// <param name="EverydayRules">What becomes everyday activity by itself; null keeps the rules, empty clears them.</param>
public sealed record SetSourceInboxRulesInput(string Source, InboxMode Mode, int MinMinutes, IReadOnlyList<string> Categories,
    IReadOnlyList<EverydayRuleData>? EverydayRules = null);
public sealed record SetSourceInboxRulesOutput;

/// <summary>What happens to the workouts a connected app reports: wait in the inbox, log the ones matching rules, or not fetch them.</summary>
public class SetSourceInboxRules(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<SetSourceInboxRulesInput, SetSourceInboxRulesOutput>
{
    public async Task<SetSourceInboxRulesOutput> Execute(SetSourceInboxRulesInput input, CancellationToken ct = default)
    {
        var repo = uow.Repo<IActivitySourceConnectionRepository>();
        var conn = await repo.ByUserId(currentUser.UserId, input.Source, ct);
        if (!conn.HasValue) throw new HealthSourceNotConnectedException("That app is not connected.");

        try { conn.Value.SetInboxRules(input.Mode, input.MinMinutes, input.Categories); }
        catch (ArgumentException ex) { throw new BloomGeneralException(ex.Message); }
        if (input.EverydayRules is { } everyday)
        {
            if (everyday.Any(r => r is null)) throw new BloomGeneralException("An everyday rule needs a category and minutes.");
            var rules = everyday.Select(r => r.ToRule()).ToList();
            try { conn.Value.SetEverydayRules(rules); }
            catch (ArgumentException ex) { throw new BloomGeneralException(ex.Message); }
        }
        await repo.Save(conn.Value);
        await uow.Do(ct);
        return new SetSourceInboxRulesOutput();
    }
}
