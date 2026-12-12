using Bloom.Application.Contracts.Ports;
using Bloom.Domain.GoogleHealth;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.GoogleHealth;

public sealed record SetGoogleExerciseRulesInput(GoogleExerciseMode Mode, int MinMinutes, IReadOnlyList<string> Categories);
public sealed record SetGoogleExerciseRulesOutput;

/// <summary>What happens to the workouts Google Health reports: wait in the inbox, log the ones matching rules, or not fetch them.</summary>
public class SetGoogleExerciseRules(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<SetGoogleExerciseRulesInput, SetGoogleExerciseRulesOutput>
{
    public async Task<SetGoogleExerciseRulesOutput> Execute(SetGoogleExerciseRulesInput input, CancellationToken ct = default)
    {
        var repo = uow.Repo<IGoogleHealthConnectionRepository>();
        var conn = await repo.ByUserId(currentUser.UserId, ct);
        if (!conn.HasValue) throw new GoogleHealthConnectionNotFoundException("Google Health is not connected.");

        conn.Value.SetExerciseRules(input.Mode, input.MinMinutes, input.Categories);
        await repo.Save(conn.Value);
        await uow.Do(ct);
        return new SetGoogleExerciseRulesOutput();
    }
}
