using System.Security.Cryptography;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Configuration.Convertors;

/// <summary>
/// Encrypts sensitive token columns at rest using DataProtection.
/// Rows written before encryption was introduced are returned as-is so existing
/// connections keep working; they get encrypted on the next token refresh.
/// </summary>
public sealed class ProtectedTokenConverter(IDataProtector protector, IDataProtector? legacy = null)
    : ValueConverter<string, string>(
        value => protector.Protect(value),
        stored => Unprotect(protector, legacy, stored))
{
    /// <summary>The current purpose first, then <paramref name="legacy"/> (tokens written under an older purpose), else as stored.</summary>
    private static string Unprotect(IDataProtector protector, IDataProtector? legacy, string stored)
    {
        try
        {
            return protector.Unprotect(stored);
        }
        catch (CryptographicException)
        {
            if (legacy is null) return stored;
            try
            {
                return legacy.Unprotect(stored);
            }
            catch (CryptographicException)
            {
                return stored;
            }
        }
    }
}
