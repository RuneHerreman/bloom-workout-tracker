namespace Bloom.Domain.LoggedWorkouts.Enums;

/// <summary>What kind of set it is; none = a working set. Drop set and failure are strength only, recovery and cool-down cardio only.</summary>
public enum SetMarker
{
    WarmUp,
    DropSet,
    Failure,
    Recovery,
    CoolDown
}
