namespace Bloom.Domain.Health;

/// <summary>What a stretch of a night was. <see cref="Asleep"/> is a source that tells asleep from awake but has no stages.</summary>
public enum SleepStageKind
{
    Awake,
    Light,
    Deep,
    Rem,
    Asleep,
}

/// <summary>One stretch of a night: its stage, from and to in seconds after the sleep started.</summary>
public readonly record struct SleepStageSpan(SleepStageKind Kind, int StartS, int EndS);
