using System.Security.Cryptography;
using System.Text;
using Bloom.Application.Contracts.Ports;
using Microsoft.AspNetCore.WebUtilities;

namespace Bloom.Infrastructure.Auth;

/// <summary>
/// 256 random bits behind a <c>bloom_pat_</c> prefix (so secret scanners and people can recognise one), stored as
/// SHA-256. A slow password hash isn't needed: the secret is random, not something a person picked, so it can't be
/// guessed from a leaked hash, and a fast hash lets every API call look its token up by index.
/// </summary>
public sealed class Sha256AccessTokenSecrets : IAccessTokenSecrets
{
    public const string Prefix = "bloom_pat_";

    public string NewSecret() => Prefix + WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(32));

    public string Hash(string secret) =>
        Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(secret)));
}
