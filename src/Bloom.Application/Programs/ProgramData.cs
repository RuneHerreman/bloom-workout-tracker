using Bloom.Domain.TrainingPrograms;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Programs;

/// <param name="Weekday">Monday to Sunday.</param>
/// <param name="TemplateId">The template done that day: strength, cardio or both.</param>
public sealed record ProgramDayData(string Weekday, Guid TemplateId, bool LongRun, bool FuelRehearsal);

/// <param name="Rir">The RIR for every working set that week; null keeps the template's.</param>
/// <param name="CardioKm">The cardio volume the week aims for; a deload week is the recovery week.</param>
public sealed record ProgramWeekData(int? Rir, int RepsDelta, int SetDelta, bool Deload, decimal? CardioKm);

/// <param name="Date">The day the workout was planned on (yyyy-MM-dd).</param>
/// <param name="To">The day it moved to; null = skipped.</param>
/// <param name="Sick">Skipped for being sick.</param>
public sealed record ProgramChangeData(DateOnly Date, DateOnly? To, bool Sick = false);

/// <summary>From this Monday on, the program is that many weeks behind the calendar (after being sick).</summary>
public sealed record ProgramShiftData(DateOnly From, int Weeks);

/// <summary>The logged workout that did the one planned on a day, said by hand; null = none of them did.</summary>
public sealed record ProgramLinkData(DateOnly Date, Guid? WorkoutId);

public sealed record ProgramData(
    Guid Id, string Name, IReadOnlyList<ProgramDayData> Days, IReadOnlyList<ProgramWeekData> Weeks,
    IReadOnlyList<ProgramChangeData> Changes, IReadOnlyList<ProgramShiftData> Shifts, IReadOnlyList<ProgramLinkData> Links, DateOnly? StartDate, bool Repeats, Guid? RaceId, DateOnly? EndDate);

internal static class ProgramMapping
{
    public static ProgramData ToData(this TrainingProgram p) => new(
        p.Id.Value, p.Name,
        [.. p.Days.Select(d => new ProgramDayData(d.Weekday.ToString(), d.TemplateId, d.LongRun, d.FuelRehearsal))],
        [.. p.Weeks.Select(w => new ProgramWeekData(w.Rir, w.RepsDelta, w.SetDelta, w.Deload, w.CardioKm))],
        [.. p.Changes.OrderBy(c => c.Date).Select(c => new ProgramChangeData(c.Date, c.To, c.Sick))],
        [.. p.Shifts.OrderBy(s => s.From).Select(s => new ProgramShiftData(s.From, s.Weeks))],
        [.. p.Links.OrderBy(l => l.Date).Select(l => new ProgramLinkData(l.Date, l.WorkoutId))],
        p.StartDate, p.Repeats, p.RaceId, p.EndDate);

    /// <summary>The user's own program, or not found.</summary>
    public static async Task<TrainingProgram> Own(this ITrainingProgramRepository repo, UserId userId, Guid id)
    {
        var program = await repo.ById(new TrainingProgramId(id));
        return program.HasValue && program.Value.UserId == userId
            ? program.Value
            : throw new TrainingProgramNotFoundException($"Program not found | User: {userId.Value} - Program: {id}");
    }
}
