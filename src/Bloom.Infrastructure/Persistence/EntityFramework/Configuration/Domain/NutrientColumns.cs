using Bloom.Domain.Nutrition;
using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Domain.Users;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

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
        if (json) return;
        foreach (var p in new[] { nameof(Nutrients.Kcal), nameof(Nutrients.ProteinG), nameof(Nutrients.CarbsG), nameof(Nutrients.FatG), nameof(Nutrients.FibreG) })
            n.Property(p).HasPrecision(8, 1);
    }
}
