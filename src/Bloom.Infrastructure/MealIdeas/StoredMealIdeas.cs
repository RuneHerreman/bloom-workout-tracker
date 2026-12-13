using System.Text.Json;
using Bloom.Application.Contracts.Ports;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Microsoft.EntityFrameworkCore;

namespace Bloom.Infrastructure.MealIdeas;

/// <summary>Meal ideas from the local table.</summary>
public sealed class StoredMealIdeas(DomainDbContext context) : IMealIdeas
{
    public const int Limit = 30;

    public async Task<IReadOnlyList<MealIdea>> For(MealOccasion occasion, CancellationToken ct = default)
    {
        var rows = await context.MealIdeas.AsNoTracking()
            .Where(i => i.Occasion == occasion).OrderByDescending(i => i.Count).Take(Limit).ToListAsync(ct);
        return rows.Select(r => new MealIdea(r.Occasion, JsonSerializer.Deserialize<List<MealIdeaFood>>(r.Foods)!, r.Count)).ToList();
    }
}
