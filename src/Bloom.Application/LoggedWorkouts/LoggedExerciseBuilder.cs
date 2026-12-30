using System.Globalization;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Body;
using Bloom.Domain.Exercises;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.LoggedWorkouts;

/// <summary>
/// Builds a workout's exercises knowing which are bodyweight exercises: those take assistance (a weight below 0), as long
/// as something is left to lift.
/// </summary>
public sealed class LoggedExerciseBuilder
{
    private readonly Dictionary<Guid, Exercise> _bodyweight;
    private readonly BodyWeightHistory _bodyWeights;

    private LoggedExerciseBuilder(Dictionary<Guid, Exercise> bodyweight, BodyWeightHistory bodyWeights)
    {
        _bodyweight = bodyweight;
        _bodyWeights = bodyWeights;
    }

    /// <param name="newWeighIns">Weigh-ins saved together with the workouts (an import).</param>
    public static async Task<LoggedExerciseBuilder> Load(
        IUnitOfWork uow, UserId userId, IEnumerable<Guid> exerciseIds, IEnumerable<(DateOnly Date, decimal Kg)>? newWeighIns = null, CancellationToken ct = default)
    {
        var repo = uow.Repo<IExerciseRepository>();
        var bodyweight = new Dictionary<Guid, Exercise>();
        foreach (var id in exerciseIds.Distinct())
            if (await repo.ById(EntityId.New<ExerciseId>(id)) is { HasValue: true } e && e.Value.BodyweightShare is not null
                && (e.Value.OwnerUserId is null || e.Value.OwnerUserId == userId))
                bodyweight[id] = e.Value;

        if (bodyweight.Count == 0) return new LoggedExerciseBuilder(bodyweight, new BodyWeightHistory([], null));

        var user = await uow.Repo<IUserRepository>().ById(userId);
        var weighIns = (await uow.Repo<IBodyMeasurementRepository>().ForUser(userId, ct: ct)).Select(m => (m.Date, Kg: m.WeightKg)).ToList();
        var known = weighIns.Select(w => w.Date).ToHashSet();
        weighIns.AddRange((newWeighIns ?? []).Where(w => BodyMeasurement.IsValidWeight(w.Kg) && known.Add(w.Date)));
        return new LoggedExerciseBuilder(bodyweight, new BodyWeightHistory(weighIns, user.HasValue ? user.Value.Weight : null));
    }

    public List<LoggedExercise> Build(IEnumerable<LoggedExerciseInput> exercises, DateTime? loggedAt)
    {
        var day = DateOnly.FromDateTime(loggedAt?.ToUniversalTime() ?? DateTime.UtcNow);
        return [.. exercises.Select(e =>
        {
            var exercise = _bodyweight.GetValueOrDefault(e.ExerciseId);
            foreach (var set in e.Sets.Where(s => s.Weight is < 0 && !string.Equals(s.Type, nameof(ExerciseType.Cardio), StringComparison.OrdinalIgnoreCase)))
                EnsureLiftable(set, exercise, day);
            return e.ToLoggedExercise(bodyweight: exercise is not null);
        })];
    }

    private void EnsureLiftable(LoggedSetInput set, Exercise? exercise, DateOnly day)
    {
        if (exercise is null)
            throw new InvalidLoadException("Weight can't be below 0. Only bodyweight exercises take assistance.");
        var unit = Enum.TryParse<WeightUnit>(set.WeightUnit, ignoreCase: true, out var u) ? u : WeightUnit.Kg;
        // Without a known body weight there is nothing to check the assistance against.
        if (_bodyWeights.On(day) is not { } bodyWeight) return;
        if (TotalLoad.Kg(set.Weight!.Value, unit, exercise.BodyweightShare, bodyWeight) > 0) return;
        throw new InvalidLoadException(string.Create(CultureInfo.InvariantCulture,
            $"{exercise.Name.Value}: {-set.Weight.Value:0.##} {unit.ToString().ToLowerInvariant()} of assistance leaves nothing to lift. You weighed {bodyWeight:0.##} kg, and this exercise moves {exercise.BodyweightShare:0.#%} of that."));
    }
}
