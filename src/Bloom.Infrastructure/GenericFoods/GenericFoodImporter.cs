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
            var count = await ImportFdcFile(path, ct: ct);
            total += count;
            logger.LogInformation("Generic foods imported | File: {File} - Foods: {Count}", Path.GetFileName(path), count);
        }
        return total;
    }

    /// <summary>
    /// Streams one download into the table a batch at a time (never the whole file in memory) and records it in
    /// <see cref="GenericFoodImport"/>, so the seeder knows it's there.
    /// </summary>
    public async Task<int> ImportFdcFile(string path, string? file = null, CancellationToken ct = default)
    {
        var count = 0;
        var batch = new List<GenericFood>(Batch);
        await foreach (var food in Foods(path, ct))
        {
            batch.Add(food);
            if (batch.Count < Batch) continue;
            count += await UpsertBatch(batch, ct);
            batch.Clear();
        }
        if (batch.Count > 0) count += await UpsertBatch(batch, ct);

        var name = file ?? Path.GetFileName(path);
        await context.GenericFoodImports.Where(i => i.File == name).ExecuteDeleteAsync(ct);
        context.GenericFoodImports.Add(new GenericFoodImport { File = name, ImportedAt = DateTimeOffset.UtcNow, Count = count });
        await context.SaveChangesAsync(ct);
        context.ChangeTracker.Clear();
        return count;
    }

    /// <summary>The foods of a download, whichever dataset it is: a Ciqual .7z, a NEVO zip of CSV, a BLS zip of Excel, else USDA's JSON.</summary>
    private static async IAsyncEnumerable<GenericFood> Foods(string path, [System.Runtime.CompilerServices.EnumeratorCancellation] CancellationToken ct)
    {
        if (CiqualDataset.IsCiqual(path) || Directory.Exists(path))
            foreach (var food in CiqualDataset.Stream(path)) yield return food;
        else if (NevoDataset.IsNevo(path))
            foreach (var food in NevoDataset.Stream(path)) yield return food;
        else if (BlsDataset.IsBls(path) || path.EndsWith(".xlsx", StringComparison.OrdinalIgnoreCase))
            foreach (var food in BlsDataset.Stream(path)) yield return food;
        else
            await foreach (var food in FdcDataset.Stream(path, ct)) yield return food;
    }

    private async Task<int> UpsertBatch(List<GenericFood> foods, CancellationToken ct)
    {
        var distinct = foods.DistinctBy(f => f.Id).ToList();
        var ids = distinct.Select(f => f.Id).ToList();
        await context.GenericFoods.Where(f => ids.Contains(f.Id)).ExecuteDeleteAsync(ct);
        context.GenericFoods.AddRange(distinct);
        await context.SaveChangesAsync(ct);
        context.ChangeTracker.Clear();
        return distinct.Count;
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
