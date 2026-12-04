namespace Bloom.Domain.Health;

/// <summary>Range checks shared by the health aggregates.</summary>
internal static class HealthValidation
{
    public const int MaxExternalIdLength = 200;

    public static string NormalizeExternalId(string externalId)
    {
        var trimmed = externalId?.Trim();
        if (string.IsNullOrEmpty(trimmed))
            throw new ArgumentException("External id cannot be empty.", nameof(externalId));
        if (trimmed.Length > MaxExternalIdLength)
            throw new ArgumentException($"External id cannot be longer than {MaxExternalIdLength} characters.", nameof(externalId));
        return trimmed;
    }

    public static void InRange(int? value, int min, int max, string name)
    {
        if (value is { } v && (v < min || v > max))
            throw new ArgumentException($"{name} must be between {min} and {max}.", name);
    }

    public static void InRange(decimal? value, decimal min, decimal max, string name)
    {
        if (value is { } v && (v < min || v > max))
            throw new ArgumentException($"{name} must be between {min} and {max}.", name);
    }

    public static decimal? Round(decimal? value, int decimals) =>
        value is { } v ? Math.Round(v, decimals, MidpointRounding.AwayFromZero) : null;
}
