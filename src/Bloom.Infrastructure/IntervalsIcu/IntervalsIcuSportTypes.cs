namespace Bloom.Infrastructure.IntervalsIcu;

/// <summary>intervals.icu's activity types in Bloom's vocabulary: the catalog exercise an activity becomes and its kind.</summary>
internal static class IntervalsIcuSportTypes
{
    internal readonly record struct Kind(string Exercise, string Category);

    internal static readonly IReadOnlyDictionary<string, Kind> Known = new Dictionary<string, Kind>(StringComparer.OrdinalIgnoreCase)
    {
        ["Run"] = new("Outdoor Run", "running"),
        ["TrailRun"] = new("Trail Run", "running"),
        ["VirtualRun"] = new("Treadmill Run", "running"),
        ["Ride"] = new("Road Cycling", "cycling"),
        ["TrackRide"] = new("Road Cycling", "cycling"),
        ["Velomobile"] = new("Road Cycling", "cycling"),
        ["VirtualRide"] = new("Indoor Cycling", "cycling"),
        ["MountainBikeRide"] = new("Mountain Biking", "cycling"),
        ["EMountainBikeRide"] = new("Mountain Biking", "cycling"),
        ["GravelRide"] = new("Gravel Cycling", "cycling"),
        ["Cyclocross"] = new("Gravel Cycling", "cycling"),
        ["EBikeRide"] = new("E-Bike Ride", "cycling"),
        ["Handcycle"] = new("Hand Cycling", "cycling"),
        ["Walk"] = new("Walking", "walking"),
        ["Hike"] = new("Hiking", "walking"),
        ["Snowshoe"] = new("Snowshoeing", "walking"),
        ["Swim"] = new("Swimming", "swimming"),
        ["OpenWaterSwim"] = new("Open Water Swimming", "swimming"),
        ["WeightTraining"] = new("Weight Training", "strength"),
        ["Workout"] = new("Weight Training", "strength"),
        ["Crossfit"] = new("CrossFit WOD", "strength"),
        ["Rowing"] = new("Rowing (On Water)", "other"),
        ["VirtualRow"] = new("Rowing Machine", "other"),
        ["Kayaking"] = new("Kayaking", "other"),
        ["Canoeing"] = new("Canoeing", "other"),
        ["StandUpPaddling"] = new("Stand Up Paddleboarding", "other"),
        ["Surfing"] = new("Surfing", "other"),
        ["Kitesurf"] = new("Surfing", "other"),
        ["Windsurf"] = new("Surfing", "other"),
        ["Sail"] = new("Sailing", "other"),
        ["NordicSki"] = new("Cross Country Skiing", "other"),
        ["RollerSki"] = new("Cross Country Skiing", "other"),
        ["VirtualSki"] = new("Cross Country Skiing", "other"),
        ["AlpineSki"] = new("Skiing", "other"),
        ["BackcountrySki"] = new("Ski Touring", "other"),
        ["Snowboard"] = new("Outdoor Snowboarding", "other"),
        ["IceSkate"] = new("Ice Skating", "other"),
        ["InlineSkate"] = new("Inline Skating", "other"),
        ["Skateboard"] = new("Skateboarding", "other"),
        ["Soccer"] = new("Soccer", "other"),
        ["Rugby"] = new("Rugby", "other"),
        ["Golf"] = new("Golf", "other"),
        ["Tennis"] = new("Tennis", "other"),
        ["Squash"] = new("Squash", "other"),
        ["Badminton"] = new("Badminton", "other"),
        ["TableTennis"] = new("Table Tennis", "other"),
        ["Pickleball"] = new("Pickleball", "other"),
        ["Padel"] = new("Padel", "other"),
        ["RockClimbing"] = new("Climbing", "other"),
        ["Yoga"] = new("Yoga", "other"),
        ["Pilates"] = new("Pilates", "other"),
        ["HighIntensityIntervalTraining"] = new("HIIT", "other"),
        ["Elliptical"] = new("Elliptical", "other"),
        ["StairStepper"] = new("Stair Climber", "other"),
        ["Wheelchair"] = new("Wheelchair Racing", "other"),
    };

    /// <summary>The kind behind an imported exercise: the one category all its types share, else null.</summary>
    internal static string? CategoryOfExercise(string exercise)
    {
        var categories = Known.Values.Where(k => k.Exercise == exercise).Select(k => k.Category).Distinct().ToList();
        return categories.Count == 1 ? categories[0] : null;
    }

    /// <summary>What a type becomes; null for a triathlon's change of clothes. A type Bloom doesn't know is a generic workout.</summary>
    internal static Kind? Of(string type) =>
        string.Equals(type, "Transition", StringComparison.OrdinalIgnoreCase) ? null
        : Known.TryGetValue(type, out var kind) ? kind
        : new Kind("Weight Training", "other");
}
