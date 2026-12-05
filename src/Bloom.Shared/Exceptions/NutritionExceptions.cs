namespace Bloom.Shared.Exceptions;

public sealed class InvalidNutritionException(string message) : BloomGeneralException(message) { }
public sealed class FoodNotFoundException(string message) : Exception(message) { }
public sealed class FoodEntryNotFoundException(string message) : Exception(message) { }
