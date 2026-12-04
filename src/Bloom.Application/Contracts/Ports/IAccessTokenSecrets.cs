namespace Bloom.Application.Contracts.Ports;

/// <summary>Makes and hashes the secrets of personal access tokens.</summary>
public interface IAccessTokenSecrets
{
    /// <summary>A new random secret, with a recognisable prefix (<c>bloom_pat_…</c>).</summary>
    string NewSecret();

    /// <summary>The value stored and looked up: a one-way hash, so a database leak exposes no usable token.</summary>
    string Hash(string secret);
}
