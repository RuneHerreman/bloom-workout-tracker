namespace Bloom.Domain.Users.ValueObjects;

/// <summary>The weight steps an exercise can be set to (#340): what gyms actually go up in.</summary>
public static class ExerciseWeightSteps
{
    public static IReadOnlyList<double> For(string unit) => unit == "lbs" ? [2.5, 5, 10] : [1.25, 2, 2.5, 5];

    public static bool IsKnown(double step) => For("kg").Contains(step) || For("lbs").Contains(step);
}
