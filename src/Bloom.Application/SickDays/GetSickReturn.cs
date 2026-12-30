using Bloom.Application.Contracts.Ports;
using Bloom.Domain.TrainingPrograms;

namespace Bloom.Application.SickDays;

/// <param name="LastDay">The last sick day, as it would be saved.</param>
/// <param name="Today">The client's date.</param>
public sealed record GetSickReturnInput(Guid Id, DateOnly LastDay, DateOnly Today);

/// <param name="Program">Null when there's nothing to choose: no program, nothing skipped for being sick, or a race that can't move.</param>
public sealed record GetSickReturnOutput(SickReturnProgramData? Program);

/// <param name="From">The Monday the choice counts from.</param>
public sealed record SickReturnProgramData(string Name, int Weeks, DateOnly From, IReadOnlyList<SickReturnOptionData> Options);

/// <param name="Week">The program's week, from 1; null = the program is over by then.</param>
public sealed record SickReturnOptionData(ProgramReturnChoice Choice, int? Week);

/// <summary>What to ask someone who is better again: where to pick the program up (#395). Changes nothing.</summary>
public class GetSickReturn(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<GetSickReturnInput, GetSickReturnOutput>
{
    public async Task<GetSickReturnOutput> Execute(GetSickReturnInput input, CancellationToken ct = default)
    {
        var period = await uow.OwnSickPeriod(currentUser, input.Id);
        var program = await uow.RunningProgram(await uow.UserWithSickDays(currentUser), ct);
        return program?.ReturnAfterSick(period.StartDate, SickPeriodAccess.BackOn(input.LastDay, input.Today)) is { } found
            ? new GetSickReturnOutput(new SickReturnProgramData(program.Name, program.Weeks.Count, found.From,
                [.. found.Options.Select(o => new SickReturnOptionData(o.Choice, o.Week))]))
            : new GetSickReturnOutput(null);
    }
}
