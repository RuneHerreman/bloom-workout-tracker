namespace Bloom.Shared.Exceptions;

public sealed class InvalidNutritionException(string message) : BloomGeneralException(message) { }
/// <summary>A barcode is already on another of your foods; sending it again with "move" takes it off that one.</summary>
public sealed class BarcodeTakenException(string message, string barcode, string foodName) : Exception(message)
{
    public string Barcode { get; } = barcode;
    public string FoodName { get; } = foodName;
}
public sealed class FoodNotFoundException(string message) : Exception(message) { }
public sealed class FoodEntryNotFoundException(string message) : Exception(message) { }

/// <summary>The outside food database didn't answer (down, slow, switched off). Callers fall back to the user's own foods.</summary>
public sealed class FoodDatabaseUnavailableException(string message, Exception? inner = null) : Exception(message, inner) { }
public sealed class SavedMealNotFoundException(string message) : Exception(message) { }
public sealed class CheckInNotFoundException(string message) : Exception(message) { }

/// <summary>A check-in can't run or be answered now: no goal yet, already answered, or switched off.</summary>
public sealed class CheckInConflictException(string message) : Exception(message) { }

/// <summary>Nutrition is switched off in the settings: its imports are refused (the data already there is kept).</summary>
public sealed class NutritionModuleOffException(string message) : Exception(message) { }
