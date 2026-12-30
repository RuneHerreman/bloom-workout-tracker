using Bloom.Domain.Exercises;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.Injuries.Enums;

namespace Bloom.Domain.Injuries;

/// <summary>
/// Which exercises an area probably has a part in (#396). Exercises list muscles, not joints, so this is a rough starting
/// list for the user to correct, never a judgement on what is safe.
/// </summary>
public static class InjuryAreas
{
    /// <param name="Main">Muscles that point to the area when the exercise mainly works them.</param>
    /// <param name="Any">Muscles that point to the area even as helpers.</param>
    private sealed record Signs(string[] Main, string[] Any, CardioDiscipline[] Cardio);

    private static readonly Dictionary<InjuryArea, Signs> ByArea = new()
    {
        [InjuryArea.Neck] = new(["Shoulders", "Front delts", "Side delts"], ["Traps"], []),
        [InjuryArea.Shoulder] = new(["Chest", "Back", "Lats"], ["Shoulders", "Front delts", "Side delts", "Rear delts"], [CardioDiscipline.Swim]),
        [InjuryArea.Elbow] = new(["Arms", "Biceps", "Triceps", "Forearms"], [], []),
        [InjuryArea.Wrist] = new(["Chest", "Shoulders", "Front delts", "Arms", "Biceps", "Triceps"], ["Forearms"], [CardioDiscipline.Row]),
        [InjuryArea.Chest] = new(["Shoulders", "Front delts"], ["Chest"], [CardioDiscipline.Swim]),
        [InjuryArea.UpperBack] = new(["Lats", "Rear delts"], ["Back", "Traps", "Mid back"], [CardioDiscipline.Swim, CardioDiscipline.Row]),
        [InjuryArea.LowerBack] = new(["Back", "Legs", "Hamstrings", "Glutes"], ["Lower back"], [CardioDiscipline.Row]),
        [InjuryArea.Hip] = new(["Quads"], ["Legs", "Glutes", "Adductors", "Abductors"], [CardioDiscipline.Run, CardioDiscipline.Ride, CardioDiscipline.Hike, CardioDiscipline.Row]),
        [InjuryArea.Thigh] = new([], ["Legs", "Quads", "Hamstrings", "Adductors"], [CardioDiscipline.Run, CardioDiscipline.Ride, CardioDiscipline.Hike, CardioDiscipline.Row]),
        [InjuryArea.Knee] = new([], ["Legs", "Quads", "Hamstrings"], [CardioDiscipline.Run, CardioDiscipline.Ride, CardioDiscipline.Hike, CardioDiscipline.Row]),
        [InjuryArea.Calf] = new(["Legs"], ["Calves"], [CardioDiscipline.Run, CardioDiscipline.Walk, CardioDiscipline.Hike]),
        [InjuryArea.Ankle] = new(["Legs"], ["Calves"], [CardioDiscipline.Run, CardioDiscipline.Walk, CardioDiscipline.Hike]),
    };

    /// <summary>Areas there's only one of.</summary>
    private static readonly HashSet<InjuryArea> Central = [InjuryArea.Neck, InjuryArea.Chest, InjuryArea.UpperBack, InjuryArea.LowerBack];

    public static bool HasSides(InjuryArea area) => !Central.Contains(area);

    /// <summary>Every muscle named above; a test holds them against <see cref="MuscleTree"/>.</summary>
    public static IEnumerable<string> MusclesUsed => ByArea.Values.SelectMany(s => s.Main.Concat(s.Any)).Distinct();

    /// <summary>False for an exercise without known muscles or discipline: nothing says so.</summary>
    /// <param name="muscles">All the exercise's muscles, with whether it mainly works them.</param>
    public static bool ProbablyAffects(InjuryArea area, IEnumerable<(string Name, bool IsMain)> muscles, CardioDiscipline? discipline)
    {
        var signs = ByArea[area];
        bool In(string[] names, string muscle) => names.Contains(muscle, StringComparer.OrdinalIgnoreCase);
        return discipline is { } d && signs.Cardio.Contains(d)
            || muscles.Any(m => In(signs.Any, m.Name) || (m.IsMain && In(signs.Main, m.Name)));
    }
}
