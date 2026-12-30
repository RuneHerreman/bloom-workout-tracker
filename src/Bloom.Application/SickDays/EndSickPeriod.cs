using Bloom.Application.Contracts.Ports;
using Bloom.Domain.TrainingPrograms;

namespace Bloom.Application.SickDays;

/// <param name="LastDay">The last sick day.</param>
/// <param name="Today">The client's date.</param>
/// <param name="Program">One of the choices of <see cref="GetSickReturn"/>; null leaves the program on the calendar.</param>
public sealed record EndSickPeriodInput(Guid Id, DateOnly LastDay, DateOnly Today, ProgramReturnChoice? Program);

public sealed record EndSickPeriodOutput(SickPeriodData Period);

/// <summary>
/// Better again (#395): ends the period, brings back the workouts that were skipped ahead and picks the program up where
/// the user said.
/// </summary>
public class EndSickPeriod(IUnitOfWork uow, ICurrentUser currentUser, TimeProvider time) : IUseCase<EndSickPeriodInput, EndSickPeriodOutput>
{
    public async Task<EndSickPeriodOutput> Execute(EndSickPeriodInput input, CancellationToken ct = default)
    {
        var period = await uow.OwnSickPeriod(currentUser, input.Id);
        SickPeriodAccess.Checked(() => { period.Change(period.StartDate, input.LastDay); return period; });
        await uow.SaveChecked(period, time, ct);

        if (await uow.RunningProgram(await uow.UserWithSickDays(currentUser), ct) is { } program)
        {
            SickPeriodAccess.Checked(() => { program.Resume(period.StartDate, SickPeriodAccess.BackOn(input.LastDay, input.Today), input.Program); return program; });
            await uow.Repo<ITrainingProgramRepository>().Save(program);
        }
        await uow.Do(ct);
        return new EndSickPeriodOutput(period.ToData());
    }
}
