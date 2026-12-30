namespace Bloom.Infrastructure.GoogleHealth;

/// <summary>Google Health's exercise types in Bloom's vocabulary: the catalog exercise a session becomes and its kind.</summary>
internal static class GoogleExerciseTypes
{
    internal readonly record struct Kind(string Exercise, string Category);

    /// <summary>Chores and hobbies Google records as "exercise" but that aren't training.</summary>
    private static readonly HashSet<string> NotTraining = new(StringComparer.OrdinalIgnoreCase)
    {
        "CLEANING", "GARDENING", "HOUSEHOLD_CHORES", "MOWING_LAWN", "SHOVELING", "WEEDING", "HOEING", "CARPENTRY", "PAINTING",
        "FISHING", "HUNTING", "MUSICAL_PERFORMANCE", "MEDITATE", "BILLIARDS", "BOWLING", "SHOOTING", "EXERCISE_TYPE_UNSPECIFIED",
    };

    private static readonly Dictionary<string, Kind> Known = new(StringComparer.OrdinalIgnoreCase)
    {
        ["RUNNING"] = new("Outdoor Run", "running"),
        ["INCLINE_RUN"] = new("Treadmill Run", "running"),
        ["TREADMILL"] = new("Treadmill Run", "running"),
        ["TRAIL_RUN"] = new("Trail Run", "running"),
        ["BIKING"] = new("Road Cycling", "cycling"),
        ["OUTDOOR_BIKE"] = new("Road Cycling", "cycling"),
        ["MOUNTAIN_BIKE"] = new("Mountain Biking", "cycling"),
        ["ELECTRIC_BIKE"] = new("E-Bike Ride", "cycling"),
        ["STATIONARY_BIKE"] = new("Indoor Cycling", "cycling"),
        ["SPINNING"] = new("Indoor Cycling", "cycling"),
        ["ASSAULT_BIKE"] = new("Indoor Cycling", "cycling"),
        ["HAND_CYCLING"] = new("Hand Cycling", "cycling"),
        ["WALKING"] = new("Walking", "walking"),
        ["POWER_WALKING"] = new("Walking", "walking"),
        ["NORDIC_WALKING"] = new("Walking", "walking"),
        ["TREADMILL_WALK"] = new("Walking", "walking"),
        ["INCLINE_WALK"] = new("Walking", "walking"),
        ["STROLLER_WALK"] = new("Walking", "walking"),
        ["WALK_WITH_WEIGHTS"] = new("Walking", "walking"),
        ["RUCKING"] = new("Hiking", "walking"),
        ["HIKING"] = new("Hiking", "walking"),
        ["BACKPACKING"] = new("Hiking", "walking"),
        ["SNOWSHOEING"] = new("Snowshoeing", "walking"),
        ["SWIMMING"] = new("Swimming", "swimming"),
        ["SWIMMING_POOL"] = new("Swimming", "swimming"),
        ["SWIMMING_OPEN_WATER"] = new("Open Water Swimming", "swimming"),
        ["WATER_AEROBICS"] = new("Swimming", "swimming"),
        ["ROWING"] = new("Rowing (On Water)", "other"),
        ["ROWING_MACHINE"] = new("Rowing Machine", "other"),
        ["ELLIPTICAL"] = new("Elliptical", "other"),
        ["STAIRCLIMBER"] = new("Stair Climber", "other"),
        ["KAYAKING"] = new("Kayaking", "other"),
        ["CANOEING"] = new("Canoeing", "other"),
        ["PADDLEBOARDING"] = new("Stand Up Paddleboarding", "other"),
        ["SURFING"] = new("Surfing", "other"),
        ["SAILING"] = new("Sailing", "other"),
        ["CROSS_COUNTRY_SKI"] = new("Cross Country Skiing", "other"),
        ["SKIING"] = new("Skiing", "other"),
        ["SNOWBOARDING"] = new("Outdoor Snowboarding", "other"),
        ["ICE_SKATING"] = new("Ice Skating", "other"),
        ["ROLLERBLADING"] = new("Inline Skating", "other"),
        ["ROLLER_SKATING"] = new("Inline Skating", "other"),
        ["SKATEBOARDING"] = new("Skateboarding", "other"),
        ["SOCCER"] = new("Soccer", "other"),
        ["BASKETBALL"] = new("Basketball", "other"),
        ["HANDBALL"] = new("Handball", "other"),
        ["RUGBY"] = new("Rugby", "other"),
        ["GOLF"] = new("Golf", "other"),
        ["TENNIS"] = new("Tennis", "other"),
        ["SQUASH"] = new("Squash", "other"),
        ["BADMINTON"] = new("Badminton", "other"),
        ["TABLE_TENNIS"] = new("Table Tennis", "other"),
        ["VOLLEYBALL"] = new("Volleyball", "other"),
        ["LACROSSE"] = new("Lacrosse", "other"),
        ["CRICKET"] = new("Cricket", "other"),
        ["PICKELBALL"] = new("Pickleball", "other"),
        ["PADEL"] = new("Padel", "other"),
        ["BOXING"] = new("Boxing", "other"),
        ["KICKBOXING"] = new("Boxing", "other"),
        ["MARTIAL_ARTS"] = new("Martial Arts", "other"),
        ["KARATE"] = new("Martial Arts", "other"),
        ["JIU_JITSU"] = new("Martial Arts", "other"),
        ["MUAY_THAI"] = new("Martial Arts", "other"),
        ["TAEKWONDO"] = new("Martial Arts", "other"),
        ["WRESTLING"] = new("Wrestling", "other"),
        ["CLIMBING"] = new("Climbing", "other"),
        ["ROCK_CLIMBING"] = new("Climbing", "other"),
        ["INDOOR_CLIMBING"] = new("Climbing", "other"),
        ["YOGA"] = new("Yoga", "other"),
        ["YOGA_BIKRAM"] = new("Yoga", "other"),
        ["YOGA_HATHA"] = new("Yoga", "other"),
        ["YOGA_POWER"] = new("Yoga", "other"),
        ["YOGA_VINYASA"] = new("Yoga", "other"),
        ["PILATES"] = new("Pilates", "other"),
        ["STRETCHING"] = new("Stretching", "other"),
        ["DANCING"] = new("Dance", "other"),
        ["ZUMBA"] = new("Dance", "other"),
        ["HIIT"] = new("HIIT", "other"),
        ["CROSSFIT"] = new("CrossFit WOD", "other"),
        ["TABATA_WORKOUT"] = new("HIIT", "other"),
        ["BOOTCAMP"] = new("HIIT", "other"),
        ["CIRCUIT_TRAINING"] = new("HIIT", "other"),
        ["INTERVAL_WORKOUT"] = new("HIIT", "other"),
        ["STRENGTH_TRAINING"] = new("Weight Training", "strength"),
        ["WEIGHTLIFTING"] = new("Weight Training", "strength"),
        ["FREE_WEIGHTS"] = new("Weight Training", "strength"),
        ["WEIGHT_MACHINES"] = new("Weight Training", "strength"),
        ["WEIGHTS"] = new("Weight Training", "strength"),
        ["POWERLIFTING"] = new("Weight Training", "strength"),
        ["FUNCTIONAL_STRENGTH_TRAINING"] = new("Weight Training", "strength"),
        ["BODY_WEIGHT"] = new("Weight Training", "strength"),
        ["CALISTHENICS"] = new("Weight Training", "strength"),
        ["CORE_TRAINING"] = new("Weight Training", "strength"),
        ["RESISTANCE_BANDS"] = new("Weight Training", "strength"),
        ["TRX"] = new("Weight Training", "strength"),
    };

    /// <summary>The kind behind an imported exercise: the one category all its types share, else null.</summary>
    internal static string? CategoryOfExercise(string exercise)
    {
        var categories = Known.Values.Where(k => k.Exercise == exercise).Select(k => k.Category).Distinct().ToList();
        return categories.Count == 1 ? categories[0] : null;
    }

    /// <summary>What a Google exercise type becomes; null for chores and hobbies. A type Bloom doesn't know yet is a generic workout.</summary>
    internal static Kind? Of(string? googleType)
    {
        if (string.IsNullOrWhiteSpace(googleType)) return null;
        if (NotTraining.Contains(googleType)) return null;
        return Known.TryGetValue(googleType, out var kind) ? kind : new Kind("Weight Training", "other");
    }
}
