using Bloom.Domain.ActivitySources;
using Bloom.Domain.ActivitySources.ValueObjects;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.ActivitySources;

/// <summary>Activities of this category up to this long become everyday activity by themselves (#392).</summary>
/// <param name="Category">running, cycling, walking, swimming, strength or other.</param>
/// <param name="MaxMinutes">1 to 600.</param>
public sealed record EverydayRuleData(string Category, int MaxMinutes)
{
    internal static IReadOnlyList<EverydayRuleData> Of(ActivitySourceConnection connection) =>
        [.. connection.EverydayRules.Select(r => new EverydayRuleData(r.Category, r.MaxMinutes))];

    internal EverydayRule ToRule()
    {
        try { return EverydayRule.Create(Category, MaxMinutes); }
        catch (ArgumentException ex) { throw new BloomGeneralException(ex.Message); }
    }
}
