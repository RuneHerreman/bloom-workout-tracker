using Bloom.Application.Contracts.Ports;
using Bloom.Domain.TrainingPrograms;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Programs;

/// <param name="Dates">The days the workouts were planned on.</param>
public sealed record SkipProgramWorkoutsInput(Guid Id, IReadOnlyList<DateOnly> Dates);

public sealed record SkipProgramWorkoutsOutput(ProgramData Program);

/// <summary>Skips planned workouts because of being sick, all in one go (#395). Getting better brings back those still to come.</summary>
public class SkipProgramWorkouts(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<SkipProgramWorkoutsInput, SkipProgramWorkoutsOutput>
{
    public const int MaxDates = 31;

    public async Task<SkipProgramWorkoutsOutput> Execute(SkipProgramWorkoutsInput input, CancellationToken ct = default)
    {
        if (input.Dates.Count is 0 or > MaxDates) throw new BloomGeneralException($"Skip 1 to {MaxDates} workouts at a time.");
        var repo = uow.Repo<ITrainingProgramRepository>();
        var program = await repo.Own(currentUser.UserId, input.Id);
        try { program.SkipSick(input.Dates); }
        catch (ArgumentException e) { throw new BloomGeneralException(e.Message); }
        await repo.Save(program);
        await uow.Do(ct);
        return new SkipProgramWorkoutsOutput(program.ToData());
    }
}
