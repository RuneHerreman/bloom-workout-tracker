namespace Bloom.Domain.WorkoutTemplates;

/// <summary>How the working sets of an exercise are loaded when Bloom suggests weights.</summary>
public enum LoadStyle
{
    /// <summary>The first working set is the heaviest at the planned RIR; the rest are a fixed share lighter.</summary>
    TopSetBackOff,
    /// <summary>Every working set at the planned RIR: the load drops a little after the first for fatigue.</summary>
    SameRir,
}
