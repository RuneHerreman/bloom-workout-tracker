using Bloom.Domain.Shared;

namespace Bloom.Domain.TrainingPrograms.ValueObjects;

/// <summary>The template done on a weekday.</summary>
public record ProgramDay : ValueObject
{
    public DayOfWeek Weekday { get; init; }
    public Guid TemplateId { get; init; }

    private ProgramDay() { }

    public static ProgramDay Create(DayOfWeek weekday, Guid templateId)
    {
        var day = new ProgramDay { Weekday = weekday, TemplateId = templateId };
        day.Validate();
        return day;
    }

    private void Validate()
    {
        if (!Enum.IsDefined(Weekday) || TemplateId == Guid.Empty) throw new ArgumentException("Pick a weekday and a template.");
    }
}
