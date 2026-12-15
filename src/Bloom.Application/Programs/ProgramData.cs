using Bloom.Domain.TrainingPrograms;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Programs;

/// <param name="Weekday">Monday to Sunday.</param>
public sealed record ProgramDayData(string Weekday, Guid TemplateId);

/// <param name="Rir">The RIR for every working set that week; null keeps the template's.</param>
public sealed record ProgramWeekData(int? Rir, int RepsDelta, int SetDelta, bool Deload);

/// <param name="Date">The day the workout was planned on (yyyy-MM-dd).</param>
/// <param name="To">The day it moved to; null = skipped.</param>
public sealed record ProgramChangeData(DateOnly Date, DateOnly? To);

public sealed record ProgramData(
    Guid Id, string Name, IReadOnlyList<ProgramDayData> Days, IReadOnlyList<ProgramWeekData> Weeks,
    IReadOnlyList<ProgramChangeData> Changes, DateOnly? StartDate, bool Repeats);

internal static class ProgramMapping
{
    public static ProgramData ToData(this TrainingProgram p) => new(
        p.Id.Value, p.Name,
        [.. p.Days.Select(d => new ProgramDayData(d.Weekday.ToString(), d.TemplateId))],
        [.. p.Weeks.Select(w => new ProgramWeekData(w.Rir, w.RepsDelta, w.SetDelta, w.Deload))],
        [.. p.Changes.OrderBy(c => c.Date).Select(c => new ProgramChangeData(c.Date, c.To))],
        p.StartDate, p.Repeats);

    /// <summary>The user's own program, or not found.</summary>
    public static async Task<TrainingProgram> Own(this ITrainingProgramRepository repo, UserId userId, Guid id)
    {
        var program = await repo.ById(new TrainingProgramId(id));
        return program.HasValue && program.Value.UserId == userId
            ? program.Value
            : throw new TrainingProgramNotFoundException($"Program not found | User: {userId.Value} - Program: {id}");
    }
}
