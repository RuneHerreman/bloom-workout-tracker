namespace Bloom.Shared.Exceptions;

public sealed class GoogleHealthConnectionNotFoundException(string message) : Exception(message) { }

/// <summary>Google no longer accepts the stored refresh token: the person has to connect again.</summary>
public sealed class GoogleHealthReconnectRequiredException(string message) : Exception(message) { }

/// <summary>Google Health refused a request (bad filter, missing scope, quota); the adapter logs Google's reason.</summary>
public sealed class GoogleHealthApiException(string message, Exception? inner = null) : Exception(message, inner) { }
