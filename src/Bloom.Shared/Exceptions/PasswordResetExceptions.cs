namespace Bloom.Shared.Exceptions;

/// <summary>The reset link was used, replaced, or is too old.</summary>
public sealed class PasswordResetLinkInvalidException(string message) : Exception(message) { }

/// <summary>Too many tries for one account; <paramref name="retryAfter"/> says when it works again.</summary>
public sealed class TooManyAttemptsException(TimeSpan retryAfter) : Exception("Too many attempts.")
{
    public TimeSpan RetryAfter { get; } = retryAfter;
}
