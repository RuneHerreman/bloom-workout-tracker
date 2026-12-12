namespace Bloom.Shared.Exceptions;

public sealed class ActivitySourceNotConnectedException(string message) : Exception(message) { }
public sealed class ActivitySourceRateLimitedException(string message) : Exception(message) { }
