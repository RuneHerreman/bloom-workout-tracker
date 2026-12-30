namespace Bloom.Shared.Exceptions;

public sealed class ActivitySourceNotConnectedException(string message) : Exception(message) { }
public sealed class ActivitySourceRateLimitedException(string message) : Exception(message) { }
/// <summary>The connected app refused Bloom's access (revoked or expired beyond refresh): the person has to reconnect.</summary>
public sealed class ActivitySourceAccessRevokedException(string message) : Exception(message) { }
/// <summary>The app didn't accept the API key the person entered.</summary>
public sealed class ActivitySourceKeyRefusedException(string message) : Exception(message) { }
public sealed class InboxActivityNotFoundException(string message) : Exception(message) { }
/// <summary>The activity was already decided, or can't become a workout.</summary>
public sealed class InboxActivityConflictException(string message) : Exception(message) { }
