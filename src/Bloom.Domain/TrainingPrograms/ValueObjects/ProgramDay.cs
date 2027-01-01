using Bloom.Domain.Shared;

namespace Bloom.Domain.TrainingPrograms.ValueObjects;

/// <summary>The template done on a weekday: strength, cardio or both in one.</summary>
public record ProgramDay : ValueObject
{
    public DayOfWeek Weekday { get; init; }
    /// <summary>A deleted template leaves the day empty.</summary>
    public Guid TemplateId { get; init; }
    /// <summary>The week's long run (or ride).</summary>
    public bool LongRun { get; init; }
    /// <summary>Practise the race-day fuel on this session; it uses the plan's race rate.</summary>
    public bool FuelRehearsal { get; init; }

    /// <summary>Fewer sets for the legs, because a hard run or ride is close. Null on a program from before it existed.</summary>
    public bool? LighterLegs { get; init; }

    private ProgramDay() { }

    public static ProgramDay Create(DayOfWeek weekday, Guid templateId, bool longRun = false, bool fuelRehearsal = false, bool lighterLegs = false)
    {
        var day = new ProgramDay { Weekday = weekday, TemplateId = templateId, LongRun = longRun, FuelRehearsal = fuelRehearsal, LighterLegs = lighterLegs };
        day.Validate();
        return day;
    }

    private void Validate()
    {
        if (!Enum.IsDefined(Weekday) || TemplateId == Guid.Empty)
            throw new ArgumentException("Pick a weekday and a template.");
    }
}
