using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.Extensions.Options;

namespace Bloom.Infrastructure.GoogleHealth;

/// <summary>
/// An access token for the Google Cloud project itself (not a person), from a service account key: a signed JWT
/// exchanged at Google's token endpoint (RFC 7523). Used to manage the webhook subscriber and per-person
/// subscriptions. Cached until shortly before it expires.
/// </summary>
public sealed class GoogleServiceAccountToken(HttpClient http, IOptions<GoogleHealthOptions> options, TimeProvider time) : IDisposable
{
    public const string Scope = "https://www.googleapis.com/auth/cloud-platform";

    private readonly SemaphoreSlim _gate = new(1, 1);
    private string? _token;
    private DateTimeOffset _expiresAt;

    public void Dispose() => _gate.Dispose();

    internal sealed record Key(
        [property: JsonPropertyName("client_email")] string ClientEmail,
        [property: JsonPropertyName("private_key")] string PrivateKey,
        [property: JsonPropertyName("token_uri")] string? TokenUri
    );

    public async Task<string> Get(CancellationToken ct)
    {
        await _gate.WaitAsync(ct);
        try
        {
            if (_token is not null && time.GetUtcNow() < _expiresAt.AddMinutes(-5)) return _token;

            var key = JsonSerializer.Deserialize<Key>(await File.ReadAllTextAsync(options.Value.ServiceAccountKeyPath, ct))
                      ?? throw new InvalidOperationException("The Google service account key file is empty.");
            var tokenUri = key.TokenUri ?? "https://oauth2.googleapis.com/token";

            using var response = await http.PostAsync(tokenUri, new FormUrlEncodedContent(new Dictionary<string, string>
            {
                ["grant_type"] = "urn:ietf:params:oauth:grant-type:jwt-bearer",
                ["assertion"] = SignedAssertion(key, tokenUri, time.GetUtcNow()),
            }), ct);
            response.EnsureSuccessStatusCode();
            var body = await response.Content.ReadFromJsonAsync<GoogleTokenResponse>(ct)
                       ?? throw new InvalidOperationException("Google sent an empty token response.");

            _token = body.AccessToken;
            _expiresAt = time.GetUtcNow().AddSeconds(body.ExpiresIn);
            return _token;
        }
        finally
        {
            _gate.Release();
        }
    }

    /// <summary>The RS256-signed JWT Google exchanges for an access token.</summary>
    internal static string SignedAssertion(Key key, string audience, DateTimeOffset now)
    {
        static string B64(byte[] bytes) => Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');
        var header = B64(JsonSerializer.SerializeToUtf8Bytes(new { alg = "RS256", typ = "JWT" }));
        var claims = B64(JsonSerializer.SerializeToUtf8Bytes(new
        {
            iss = key.ClientEmail,
            scope = Scope,
            aud = audience,
            iat = now.ToUnixTimeSeconds(),
            exp = now.AddMinutes(60).ToUnixTimeSeconds(),
        }));
        using var rsa = RSA.Create();
        rsa.ImportFromPem(key.PrivateKey);
        var signature = rsa.SignData(Encoding.ASCII.GetBytes($"{header}.{claims}"), HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1);
        return $"{header}.{claims}.{B64(signature)}";
    }
}
