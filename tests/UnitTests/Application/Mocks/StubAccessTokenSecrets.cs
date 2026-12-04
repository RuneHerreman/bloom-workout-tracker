using Bloom.Application.Contracts.Ports;

namespace UnitTests.Application.Mocks;

/// <summary>Predictable secrets (bloom_pat_1, bloom_pat_2, …) with a readable "hash".</summary>
public sealed class StubAccessTokenSecrets : IAccessTokenSecrets
{
    private int _next;

    public string NewSecret() => $"bloom_pat_{++_next}";

    public string Hash(string secret) => $"hash:{secret}";
}
