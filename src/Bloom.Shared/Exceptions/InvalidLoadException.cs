namespace Bloom.Shared.Exceptions;

/// <summary>A set's weight can't be: below 0, or more assistance than the body weight it takes off.</summary>
public sealed class InvalidLoadException(string message) : BloomGeneralException(message) { }
