using Bloom.Application;
using Bloom.Application.Contracts;
using Bloom.Domain.Body;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Microsoft.EntityFrameworkCore;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Queries;

/// <summary>Fills in the total load of bodyweight sets for the read side; the rule itself is <see cref="TotalLoad"/>.</summary>
internal sealed class BodyweightLoads
{
    private readonly Dictionary<Guid, decimal> _shares;
    private readonly Dictionary<Guid, BodyWeightHistory> _bodyWeights;
    private readonly Dictionary<Guid, TimeZoneInfo> _zones;

    private BodyweightLoads(Dictionary<Guid, decimal> shares, Dictionary<Guid, BodyWeightHistory> bodyWeights, Dictionary<Guid, TimeZoneInfo> zones)
    {
        _shares = shares;
        _bodyWeights = bodyWeights;
        _zones = zones;
    }

    public static async Task<BodyweightLoads> For(QueryDbContext context, IReadOnlyCollection<Guid> userIds, CancellationToken ct)
    {
        var shares = await context.Exercises
            .Where(e => e.BodyweightShare != null)
            .Select(e => new { e.Id, e.BodyweightShare })
            .ToDictionaryAsync(e => e.Id, e => e.BodyweightShare!.Value, ct);
        if (shares.Count == 0 || userIds.Count == 0) return new BodyweightLoads([], [], []);

        var profiles = await context.Users.Where(u => userIds.Contains(u.Id))
            .Select(u => new { u.Id, u.Weight, TimeZone = EF.Property<string?>(u, "TimeZone") }).ToListAsync(ct);
        var weighIns = (await context.WeighIns.Where(w => userIds.Contains(w.UserId)).ToListAsync(ct)).ToLookup(w => w.UserId);
        return new BodyweightLoads(shares, profiles.ToDictionary(
            u => u.Id, u => new BodyWeightHistory(weighIns[u.Id].Select(w => (w.Date, w.WeightKg)), u.Weight)),
            profiles.ToDictionary(u => u.Id, u => LocalDays.Zone(u.TimeZone)));
    }

    /// <summary>Null when the exercise isn't a bodyweight exercise. Until a body weight is known only the added weight counts.</summary>
    public decimal? Kg(Guid userId, Guid exerciseId, DateTime loggedAt, WeightData? weight) =>
        weight is not null && _shares.TryGetValue(exerciseId, out var share) && _bodyWeights.TryGetValue(userId, out var history)
            ? decimal.Round(TotalLoad.Kg(weight.Value, weight.Unit, share, history.On(LocalDays.Of(loggedAt, _zones.GetValueOrDefault(userId, TimeZoneInfo.Utc))) ?? 0), 2)
            : null;

    public static async Task<IReadOnlyList<LoggedWorkoutData>> Fill(QueryDbContext context, IReadOnlyList<LoggedWorkoutData> workouts, CancellationToken ct)
    {
        var loads = await For(context, [.. workouts.Select(w => w.UserId).Distinct()], ct);
        return loads._shares.Count == 0 ? workouts : [.. workouts.Select(loads.Fill)];
    }

    private LoggedWorkoutData Fill(LoggedWorkoutData workout) =>
        !workout.LoggedExercises.Any(e => _shares.ContainsKey(e.ExerciseId)) ? workout : workout with
        {
            LoggedExercises = [.. workout.LoggedExercises.Select(e => !_shares.ContainsKey(e.ExerciseId) ? e : e with
            {
                Sets = [.. e.Sets.Select(s => s with { LoadKg = Kg(workout.UserId, e.ExerciseId, workout.LoggedAt, s.Weight) })],
            })],
        };
}
