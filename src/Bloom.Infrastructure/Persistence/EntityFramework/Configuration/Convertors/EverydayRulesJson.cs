using System.Text.Json;
using Bloom.Domain.ActivitySources.ValueObjects;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Configuration.Convertors;

/// <summary>A connection's everyday rules as a small JSON array.</summary>
internal static class EverydayRulesJson
{
    private sealed record Stored(string Category, int MaxMinutes);

    private static string Serialize(IReadOnlyList<EverydayRule> rules) =>
        JsonSerializer.Serialize(rules.Select(r => new Stored(r.Category, r.MaxMinutes)));

    private static IReadOnlyList<EverydayRule> Deserialize(string json) =>
        [.. JsonSerializer.Deserialize<List<Stored>>(json)!.Select(r => EverydayRule.Create(r.Category, r.MaxMinutes))];

    public static readonly ValueConverter<IReadOnlyList<EverydayRule>, string> Converter = new(r => Serialize(r), s => Deserialize(s));

    public static readonly ValueComparer<IReadOnlyList<EverydayRule>> Comparer = new(
        (a, b) => a!.SequenceEqual(b!),
        r => r.Aggregate(0, (hash, rule) => HashCode.Combine(hash, rule)),
        r => r);
}
