using System.Security.Cryptography;
using Bloom.Application.Contracts.Ports;
using Microsoft.AspNetCore.DataProtection;

namespace Bloom.Infrastructure.Auth;

/// <summary>Unsubscribe links signed with the app's data protection keys. They don't expire: old emails keep working.</summary>
public sealed class DataProtectedUnsubscribeTokens(IDataProtectionProvider provider) : IUnsubscribeTokens
{
    private readonly IDataProtector _protector = provider.CreateProtector("Emailing.Unsubscribe");

    public string Create(UnsubscribeRequest request) => _protector.Protect($"{request.UserId:N}|{request.Email}");

    public UnsubscribeRequest? Read(string token)
    {
        try
        {
            var parts = _protector.Unprotect(token).Split('|', 2);
            return parts.Length == 2 && Guid.TryParseExact(parts[0], "N", out var userId)
                ? new UnsubscribeRequest(userId, parts[1])
                : null;
        }
        catch (Exception ex) when (ex is CryptographicException or FormatException)
        {
            return null;
        }
    }
}
