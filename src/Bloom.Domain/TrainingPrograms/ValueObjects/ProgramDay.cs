using Bloom.Domain.Shared;

namespace Bloom.Domain.TrainingPrograms.ValueObjects;

/// <summary>What is done on a weekday: a strength template, a cardio session, or both (#352).</summary>
public record ProgramDay : ValueObject
{
    public DayOfWeek Weekday { get; init; }
    public Guid? TemplateId { get; init; }
    /// <summary>A <see cref="CardioSessions.CardioSession"/>; a deleted one leaves the day without it.</summary>
    public Guid? CardioSessionId { get; init; }
    /// <summary>The week's long run (or ride).</summary>
    public bool LongRun { get; init; }
    /// <summary>Practise the race-day fuel on this session; it uses the plan's race rate.</summary>
    public bool FuelRehearsal { get; init; }

    private ProgramDay() { }

    public static ProgramDay Create(DayOfWeek weekday, Guid? templateId, Guid? cardioSessionId = null, bool longRun = false, bool fuelRehearsal = false)
    {
        var day = new ProgramDay
        {
            Weekday = weekday,
            TemplateId = templateId,
            CardioSessionId = cardioSessionId,
            LongRun = longRun,
            FuelRehearsal = fuelRehearsal,
        };
        day.Validate();
        return day;
    }

    private void Validate()
    {
        if (!Enum.IsDefined(Weekday) || ((TemplateId ?? Guid.Empty) == Guid.Empty && (CardioSessionId ?? Guid.Empty) == Guid.Empty))
            throw new ArgumentException("Pick a weekday and a template or a cardio session.");
        if ((LongRun || FuelRehearsal) && CardioSessionId is null)
            throw new ArgumentException("A long run or fuel rehearsal needs a cardio session.");
    }
}
