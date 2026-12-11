namespace Bloom.Application.Contracts.Ports;

/// <summary>Counts tries per key (what is tried and for which address) and refuses more after too many.</summary>
public interface IAttemptLimit
{
    /// <summary>Throws <see cref="Bloom.Shared.Exceptions.TooManyAttemptsException"/> once <paramref name="limit"/> tries were counted.</summary>
    void EnsureAllowed(string key, int limit);

    void Count(string key);

    void Clear(string key);
}
