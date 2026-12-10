namespace Bloom.Shared.Exceptions;

public sealed class InvalidGoalException(string message) : BloomGeneralException(message) { }
public sealed class GoalNotFoundException(string message) : Exception(message) { }

/// <summary>Goals are switched off in the settings: nothing can be added or changed (what's there is kept).</summary>
public sealed class GoalsModuleOffException(string message) : Exception(message) { }
