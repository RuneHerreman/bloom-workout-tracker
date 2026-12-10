using System.Text.Json;
using System.Text.Json.Serialization;
using Bloom.Domain.Users.ValueObjects;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Configuration.Convertors;

/// <summary>Stores <see cref="HeartRateZones"/> as a small JSON object; reading goes through the validating factory.</summary>
internal static class HeartRateZonesJson
{
    private static readonly JsonSerializerOptions Options = new()
    {
        Converters = { new JsonStringEnumConverter() },
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
    };

    private sealed record Stored(HeartRateZoneMethod Method, int? MaxHr, int? RestingHr, int? Lthr, int[] UpperBounds);

    public static string Serialize(HeartRateZones z) =>
        JsonSerializer.Serialize(new Stored(z.Method, z.MaxHr, z.RestingHr, z.Lthr, z.UpperBounds), Options);

    public static HeartRateZones Deserialize(string json)
    {
        var s = JsonSerializer.Deserialize<Stored>(json, Options)!;
        // Automatic bounds always follow from the figures, so they are recalculated rather than read.
        return HeartRateZones.Create(s.Method, s.MaxHr, s.RestingHr, s.Lthr, s.Method == HeartRateZoneMethod.Automatic ? null : s.UpperBounds);
    }

    public static readonly ValueConverter<HeartRateZones?, string> Converter = new(z => Serialize(z!), s => Deserialize(s));

    public static readonly ValueComparer<HeartRateZones?> Comparer = new(
        (a, b) => (a == null && b == null) || (a != null && b != null && Serialize(a) == Serialize(b)),
        z => z == null ? 0 : Serialize(z).GetHashCode(StringComparison.Ordinal),
        z => z == null ? null : Deserialize(Serialize(z)));
}
