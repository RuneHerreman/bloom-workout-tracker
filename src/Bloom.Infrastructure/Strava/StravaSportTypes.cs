namespace Bloom.Infrastructure.Strava;

/// <summary>Strava's sport types and the Bloom catalog exercise each one is imported as.</summary>
public static class StravaSportTypes
{
    /// <summary>The kind of a sport type for inbox rules: running, cycling, walking, swimming, strength or other.</summary>
    public static string Category(string sportType) => sportType switch
    {
        _ when sportType.EndsWith("Run", StringComparison.OrdinalIgnoreCase) => "running",
        _ when sportType.EndsWith("Ride", StringComparison.OrdinalIgnoreCase)
               || sportType is "Velomobile" or "Handcycle" => "cycling",
        "Walk" or "Hike" => "walking",
        "Swim" => "swimming",
        "WeightTraining" or "Workout" or "Crossfit" or "CrossfitWorkout" => "strength",
        _ => "other",
    };

    /// <summary>The kind behind an imported exercise: the one category all its sport types share, else null.</summary>
    public static string? CategoryOfExercise(string exercise)
    {
        var categories = ExerciseNames.Where(e => e.Value == exercise).Select(e => Category(e.Key)).Distinct().ToList();
        return categories.Count == 1 ? categories[0] : null;
    }

    /// <summary>What a sport type missing from <see cref="ExerciseNames"/> (one Strava added later) becomes.</summary>
    public const string Fallback = "Outdoor Run";

    public static readonly IReadOnlyDictionary<string, string> ExerciseNames = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
    {
        // Running
        ["Run"] = "Outdoor Run",
        ["TrailRun"] = "Trail Run",
        ["VirtualRun"] = "Treadmill Run",
        // Cycling
        ["Ride"] = "Road Cycling",
        ["VirtualRide"] = "Indoor Cycling",
        ["MountainBikeRide"] = "Mountain Biking",
        ["EMountainBikeRide"] = "Mountain Biking",
        ["GravelRide"] = "Gravel Cycling",
        ["EBikeRide"] = "E-Bike Ride",
        ["Velomobile"] = "Road Cycling",
        ["Handcycle"] = "Hand Cycling",
        // Swimming & water
        ["Swim"] = "Swimming",
        ["OpenWaterSwim"] = "Open Water Swimming",
        ["Rowing"] = "Rowing (On Water)",
        ["VirtualRow"] = "Rowing Machine",
        ["Kayaking"] = "Kayaking",
        ["Canoeing"] = "Canoeing",
        ["StandUpPaddling"] = "Stand Up Paddleboarding",
        ["Surfing"] = "Surfing",
        ["Surf"] = "Surfing",
        ["Kitesurf"] = "Surfing",
        ["Windsurf"] = "Surfing",
        ["Sail"] = "Sailing",
        // Walking & hiking
        ["Walk"] = "Walking",
        ["Hike"] = "Hiking",
        ["Snowshoe"] = "Snowshoeing",
        // Snow & ice
        ["NordicSki"] = "Cross Country Skiing",
        ["AlpineSki"] = "Skiing",
        ["BackcountrySki"] = "Ski Touring",
        ["RollerSki"] = "Cross Country Skiing",
        ["Snowboard"] = "Outdoor Snowboarding",
        ["IceSkate"] = "Ice Skating",
        ["InlineSkate"] = "Inline Skating",
        ["Skateboard"] = "Skateboarding",
        // Team & racket sports
        ["Soccer"] = "Soccer",
        ["Football"] = "Soccer",
        ["Basketball"] = "Basketball",
        ["Handball"] = "Handball",
        ["Rugby"] = "Rugby",
        ["Golf"] = "Golf",
        ["Tennis"] = "Tennis",
        ["Squash"] = "Squash",
        ["Badminton"] = "Badminton",
        ["TableTennis"] = "Table Tennis",
        ["Volleyball"] = "Volleyball",
        ["Lacrosse"] = "Lacrosse",
        ["Cricket"] = "Cricket",
        ["Pickleball"] = "Pickleball",
        ["Padel"] = "Padel",
        // Combat
        ["Boxing"] = "Boxing",
        ["MartialArts"] = "Martial Arts",
        ["Wrestling"] = "Wrestling",
        // Climbing
        ["RockClimbing"] = "Climbing",
        // Fitness & gym
        ["Yoga"] = "Yoga",
        ["Pilates"] = "Pilates",
        ["CrossfitWorkout"] = "CrossFit WOD",
        ["Crossfit"] = "CrossFit WOD",
        ["HighIntensityIntervalTraining"] = "HIIT",
        ["Elliptical"] = "Elliptical",
        ["StairStepper"] = "Stair Climber",
        ["Stretching"] = "Stretching",
        ["Dance"] = "Dance",
        ["WeightTraining"] = "Weight Training",
        ["Workout"] = "Weight Training",
        // Accessible sports
        ["Wheelchair"] = "Wheelchair Racing",
    };
}
