using Aornis;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Users;

namespace UnitTests.Application.Mocks;

public sealed class InMemoryFoodRepository : IFoodRepository
{
    private readonly Dictionary<FoodId, Food> _store = new();

    public IReadOnlyCollection<Food> All => _store.Values;

    public Task<bool> Exists(FoodId id) => Task.FromResult(_store.ContainsKey(id));

    public Task<Optional<Food>> ById(FoodId id)
    {
        _store.TryGetValue(id, out Food? entity);
        return Task.FromResult(Optional.Of(entity));
    }

    public Task Save(Food aggregateRoot)
    {
        _store[aggregateRoot.Id] = aggregateRoot;
        return Task.CompletedTask;
    }

    public Task Remove(Food aggregateRoot)
    {
        _store.Remove(aggregateRoot.Id);
        return Task.CompletedTask;
    }

    public Task<IReadOnlyList<Food>> ForUser(UserId userId, string? search = null, int limit = 200, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<Food>>(_store.Values
            .Where(f => f.UserId == userId && (string.IsNullOrWhiteSpace(search)
                || f.Name.Contains(search, StringComparison.OrdinalIgnoreCase)
                || (f.Brand?.Contains(search, StringComparison.OrdinalIgnoreCase) ?? false)))
            .OrderBy(f => f.Name)
            .Take(limit)
            .ToList());

    public Task<IReadOnlyList<Food>> WithIds(UserId userId, IReadOnlyCollection<FoodId> ids, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<Food>>(_store.Values.Where(f => f.UserId == userId && ids.Contains(f.Id)).ToList());

    public Task<Food?> ByExternalId(UserId userId, FoodSource source, string externalId, CancellationToken ct = default) =>
        Task.FromResult(_store.Values.FirstOrDefault(f => f.UserId == userId && f.Source == source && f.ExternalId == externalId));

    public Task<IReadOnlyList<Food>> ByBarcode(UserId userId, string code, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<Food>>(_store.Values
            .Where(f => f.UserId == userId && f.Barcodes.Any(b => b.Code == code))
            .OrderBy(f => f.CreatedAt)
            .ToList());

    public Task<IReadOnlyList<Food>> WithExternalIds(UserId userId, FoodSource source, IReadOnlyCollection<string> externalIds, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<Food>>(_store.Values
            .Where(f => f.UserId == userId && f.Source == source && f.ExternalId != null && externalIds.Contains(f.ExternalId))
            .ToList());
}
