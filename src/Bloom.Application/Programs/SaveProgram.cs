using Bloom.Application.Contracts.Ports;
using Bloom.Domain.TrainingPrograms;
using Bloom.Domain.TrainingPrograms.ValueObjects;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Programs;

/// <param name="Id">The program to change; null makes a new one.</param>
public sealed record SaveProgramInput(Guid? Id, string Name, IReadOnlyList<ProgramDayData> Days, IReadOnlyList<ProgramWeekData> Weeks);

public sealed record SaveProgramOutput(ProgramData Program);

/// <summary>Creates a program or changes its name, days and weeks (#156).</summary>
public class SaveProgram(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<SaveProgramInput, SaveProgramOutput>
{
    public async Task<SaveProgramOutput> Execute(SaveProgramInput input, CancellationToken ct = default)
    {
        var repo = uow.Repo<ITrainingProgramRepository>();
        var days = input.Days.Select(d => ProgramDay.Create(Weekday(d.Weekday), d.TemplateId, d.LongRun, d.FuelRehearsal, d.LighterLegs)).ToList();
        var weeks = input.Weeks.Select(w => ProgramWeek.Create(w.Rir, w.RepsDelta, w.SetDelta, w.Deload, w.CardioKm,
            (w.Distances ?? []).Select(d => ProgramDistance.Create(Weekday(d.Weekday), d.Km)))).ToList();

        TrainingProgram program;
        if (input.Id is { } id)
        {
            program = await repo.Own(currentUser.UserId, id);
            program.Update(input.Name, days, weeks);
        }
        else program = TrainingProgram.Create(currentUser.UserId, input.Name, days, weeks);

        await repo.Save(program);
        await uow.Do(ct);
        return new SaveProgramOutput(program.ToData());
    }

    private static DayOfWeek Weekday(string name) =>
        Enum.TryParse<DayOfWeek>(name, out var day) ? day : throw new BloomGeneralException($"Unknown weekday: {name}");
}
