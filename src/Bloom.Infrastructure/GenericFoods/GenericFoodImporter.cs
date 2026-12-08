using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Bloom.Infrastructure.GenericFoods;

/// <summary>
/// Fills the generic foods table from dataset downloads, once (`dotnet Bloom.Main.dll import-generic-foods &lt;files&gt;`).
/// Running it again with a newer download replaces the rows with the same ids; users' copies keep their own values.
/// </summary>
public sealed class GenericFoodImporter(DomainDbContext context, ILogger<GenericFoodImporter> logger)
{
    private const int Batch = 1000;

    public async Task<int> ImportFdc(IReadOnlyList<string> paths, CancellationToken ct = default)
    {
        var total = 0;
        foreach (var path in paths)
        {
            var foods = await FdcDataset.Read(path, ct);
            total += await Upsert(foods, ct);
            logger.LogInformation("Generic foods imported | File: {File} - Foods: {Count}", Path.GetFileName(path), foods.Count);
        }
        return total;
    }

    public async Task<int> Upsert(IReadOnlyList<GenericFood> foods, CancellationToken ct = default)
    {
        await using var tx = await context.Database.BeginTransactionAsync(ct);
        foreach (var chunk in foods.Chunk(Batch))
        {
            var ids = chunk.Select(f => f.Id).ToList();
            await context.GenericFoods.Where(f => ids.Contains(f.Id)).ExecuteDeleteAsync(ct);
            context.GenericFoods.AddRange(chunk);
            await context.SaveChangesAsync(ct);
            context.ChangeTracker.Clear();
        }
        await tx.CommitAsync(ct);
        return foods.Count;
    }
}
