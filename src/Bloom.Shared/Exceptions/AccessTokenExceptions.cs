namespace Bloom.Shared.Exceptions;

public sealed class InvalidAccessTokenException(string message) : BloomGeneralException(message) { }
public sealed class AccessTokenNotFoundException(string message) : Exception(message) { }
