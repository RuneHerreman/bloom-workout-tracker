namespace Bloom.Shared.Exceptions;

public sealed class ActivitySourceNotConnectedException(string message) : Exception(message) { }
public sealed class ActivitySourceRateLimitedException(string message) : Exception(message) { }
public sealed class InboxActivityNotFoundException(string message) : Exception(message) { }
/// <summary>The activity was already decided, or can't become a workout.</summary>
public sealed class InboxActivityConflictException(string message) : Exception(message) { }
