namespace Bloom.Domain.LoggedWorkouts;

/// <summary>The moment in a recording that a set peaked: the set by its exercise's and its own order, seconds after the start.</summary>
public readonly record struct SetHeartRatePeak(int ExerciseOrder, int SetOrder, int Second);
