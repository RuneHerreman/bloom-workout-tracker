using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Configuration.Convertors;

/// <summary>
/// Something by name (gear icons, gear limits) as a small JSON object. Stored through a string so
/// Npgsql needs no dynamic JSON support; the comparer lets EF see changes inside it.
/// </summary>
internal static class DictionaryJson
{
    public static PropertyBuilder<Dictionary<string, T>> IsJsonObject<T>(this PropertyBuilder<Dictionary<string, T>> property)
        where T : notnull =>
        property
            .HasColumnType("jsonb")
            .HasConversion(
                v => JsonSerializer.Serialize(v, (JsonSerializerOptions?)null),
                v => JsonSerializer.Deserialize<Dictionary<string, T>>(v, (JsonSerializerOptions?)null) ?? new Dictionary<string, T>(),
                new ValueComparer<Dictionary<string, T>>(
                    (a, b) => a != null && b != null && a.Count == b.Count && !a.Except(b).Any(),
                    v => v.Aggregate(0, (h, kv) => HashCode.Combine(h, kv.Key.GetHashCode(), kv.Value.GetHashCode())),
                    v => new Dictionary<string, T>(v)))
            .HasDefaultValueSql("'{}'::jsonb")
            .IsRequired();
}
