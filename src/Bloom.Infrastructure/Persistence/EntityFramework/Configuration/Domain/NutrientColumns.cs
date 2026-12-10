using System.Text.Json;
using Bloom.Domain.Nutrition.ValueObjects;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Configuration.Domain;

internal static class NutrientColumns
{
    public static void Map<TOwner>(OwnedNavigationBuilder<TOwner, Nutrients> n, bool json = false) where TOwner : class
    {
        n.Property(p => p.Kcal);
        n.Property(p => p.ProteinG);
        n.Property(p => p.CarbsG);
        n.Property(p => p.FatG);
        n.Property(p => p.FibreG).IsRequired(false);
        // The other nutrients are sparse (most foods know a handful): one JSON object of key → amount, not 50 columns.
        var other = n.Property(p => p.Other).HasConversion(OtherConverter, OtherComparer);
        // Inside a JSON document (entries, ingredients, meal items) rows from before the catalog simply lack it.
        if (json) { other.IsRequired(false); return; }
        other.IsRequired().HasColumnType("jsonb").HasDefaultValueSql("'{}'::jsonb");
        foreach (var p in new[] { nameof(Nutrients.Kcal), nameof(Nutrients.ProteinG), nameof(Nutrients.CarbsG), nameof(Nutrients.FatG), nameof(Nutrients.FibreG) })
            n.Property(p).HasPrecision(8, 1);
    }

    internal static readonly ValueConverter<IReadOnlyDictionary<string, decimal>, string> OtherConverter = new(
        v => JsonSerializer.Serialize(v, (JsonSerializerOptions?)null),
        v => JsonSerializer.Deserialize<Dictionary<string, decimal>>(v, (JsonSerializerOptions?)null) ?? new Dictionary<string, decimal>());

    internal static readonly ValueComparer<IReadOnlyDictionary<string, decimal>> OtherComparer = new(
        (a, b) => a!.Count == b!.Count && a.All(p => b.ContainsKey(p.Key) && b[p.Key] == p.Value),
        v => v.Aggregate(0, (h, p) => HashCode.Combine(h, p.Key, p.Value)),
        v => v.ToDictionary(p => p.Key, p => p.Value));
}
