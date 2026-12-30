namespace Bloom.Domain.TrainingPrograms;

/// <summary>Where to pick a program up after being sick.</summary>
public enum ProgramReturnChoice
{
    /// <summary>The week of the first skipped workout.</summary>
    ContinueWhereLeftOff,
    /// <summary>The week before that one, once more.</summary>
    RepeatLastWeek,
    /// <summary>The week the calendar is at; the skipped ones are lost.</summary>
    CurrentWeek,
}

/// <param name="Week">The program's week, from 1; null when the program is over by then.</param>
/// <param name="WeeksBack">How far behind the calendar that is.</param>
public sealed record ProgramReturnOption(ProgramReturnChoice Choice, int? Week, int WeeksBack);

/// <summary>The choices there are (#395): never one that comes down to the same week as another.</summary>
/// <param name="From">The Monday of the week with the next planned workout.</param>
public sealed record ProgramReturn(DateOnly From, IReadOnlyList<ProgramReturnOption> Options);
