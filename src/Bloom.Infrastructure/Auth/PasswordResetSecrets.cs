using System.Security.Cryptography;
using System.Text;
using Bloom.Application.Contracts.Ports;
using Microsoft.AspNetCore.WebUtilities;

namespace Bloom.Infrastructure.Auth;

/// <summary>256 random bits, stored as SHA-256 (a fast hash is enough for a secret nobody picked; see <see cref="Sha256AccessTokenSecrets"/>).</summary>
public sealed class PasswordResetSecrets : IPasswordResetSecrets
{
    public string NewSecret() => WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(32));

    public string Hash(string secret) => Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(secret)));
}
