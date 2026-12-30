namespace Bloom.Application.Nutrition;

/// <summary>How much an eating habit still counts: what you had this week says more than what you had last month.</summary>
internal static class Habit
{
    /// <summary>After this many days a time counts half.</summary>
    public const double HalfLifeDays = 14;

    public static double Weight(DateOnly day, DateOnly today) => Math.Pow(0.5, Math.Max(0, today.DayNumber - day.DayNumber) / HalfLifeDays);
}
