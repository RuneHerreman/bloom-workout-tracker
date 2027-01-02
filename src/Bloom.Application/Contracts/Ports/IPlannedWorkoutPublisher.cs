using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.LoggedWorkouts.Enums;

namespace Bloom.Application.Contracts.Ports;

/// <summary>A heart-rate zone to hold, by Bloom's own bounds.</summary>
/// <param name="LowPercent">The zone's lower edge as a percentage of max heart rate; null (with the upper) when the person's max isn't known.</param>
public sealed record PlannedHeartRate(int Zone, int? LowPercent = null, int? HighPercent = null);

/// <summary>One step: it ends after <paramref name="Duration"/>, or after <paramref name="Km"/> when there is no time.</summary>
/// <param name="Marker">WarmUp, Recovery or CoolDown; null = the work.</param>
/// <param name="PaceSeconds">Seconds per km to hold.</param>
public sealed record PlannedWorkoutStep(SetMarker? Marker, TimeSpan? Duration, decimal? Km, int? PaceSeconds = null, PlannedHeartRate? HeartRate = null);

/// <param name="Key">The same for the same planned workout, however often it is sent.</param>
public sealed record PlannedWorkout(string Key, DateOnly Date, string Name, CardioDiscipline Discipline, IReadOnlyList<PlannedWorkoutStep> Steps);

/// <summary>
/// An app with a calendar that takes planned workouts (#354), from where they get to a bike computer or watch. It uses the
/// connection of the <see cref="IActivitySource"/> with the same name. Both calls throw <see cref="Bloom.Shared.Exceptions.ActivitySourceAccessRevokedException"/>
/// when the app refuses access.
/// </summary>
public interface IPlannedWorkoutPublisher
{
    /// <summary>The name of the connected app (<see cref="IActivitySource.Name"/>).</summary>
    string Source { get; }

    /// <summary>The kinds of cardio it is sent.</summary>
    IReadOnlySet<CardioDiscipline> Disciplines { get; }

    /// <summary>Puts a workout on the calendar, or changes the one with this id (made again when the person deleted it there). Returns its id.</summary>
    Task<string> Publish(string accessToken, PlannedWorkout workout, string? id, CancellationToken ct = default);

    /// <summary>Takes a workout off the calendar; one that is already gone is fine.</summary>
    Task Remove(string accessToken, string id, CancellationToken ct = default);
}
