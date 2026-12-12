namespace Bloom.Shared.Exceptions;

public sealed class HealthSourceNotConnectedException(string message) : Exception(message) { }

/// <summary>The source no longer accepts the stored refresh token: the person has to connect again.</summary>
public sealed class HealthSourceReconnectRequiredException(string message) : Exception(message) { }

/// <summary>A health source refused a request (bad filter, missing permission, quota); the adapter logs the source's reason.</summary>
public sealed class HealthSourceApiException(string message, Exception? inner = null) : Exception(message, inner) { }
