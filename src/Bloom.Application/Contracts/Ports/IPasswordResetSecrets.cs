namespace Bloom.Application.Contracts.Ports;

/// <summary>Makes and hashes the secrets in password reset links.</summary>
public interface IPasswordResetSecrets
{
    string NewSecret();

    /// <summary>The value stored and looked up: a one-way hash, so a database leak exposes no usable link.</summary>
    string Hash(string secret);
}
