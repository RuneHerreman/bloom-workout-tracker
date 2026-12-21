namespace Bloom.Domain.Exercises.Enums;

/// <summary>
/// What kind of cardio an exercise is, where that changes the maths: a swim's pace is per 100 m, the others per km;
/// calories, best efforts and race fuel depend on it. Sports and gym machines have none.
/// </summary>
public enum CardioDiscipline { Run, Ride, Swim, Walk, Hike, Row }
