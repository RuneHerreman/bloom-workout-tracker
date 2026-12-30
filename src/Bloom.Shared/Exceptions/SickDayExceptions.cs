namespace Bloom.Shared.Exceptions;

/// <summary>No such sick period, or someone else's.</summary>
public sealed class SickPeriodNotFoundException(string message) : Exception(message) { }

/// <summary>Dates that can't be a sick period: in the future, the wrong way round or over another one.</summary>
public sealed class InvalidSickPeriodException(string message) : BloomGeneralException(message) { }

/// <summary>No such injury, or someone else's.</summary>
public sealed class InjuryNotFoundException(string message) : Exception(message) { }

/// <summary>An injury that can't be: in the future, the wrong way round, or an unknown area or side.</summary>
public sealed class InvalidInjuryException(string message) : BloomGeneralException(message) { }

/// <summary>Sick days and injuries are switched off in the settings.</summary>
public sealed class SickDaysOffException(string message) : Exception(message) { }
