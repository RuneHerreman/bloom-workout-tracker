using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.Nutrition;

public interface IFoodRepository : IRepository<Food, FoodId>
{
    /// <summary>The user's foods, by name; with <paramref name="search"/>, those whose name or brand contains it.</summary>
    Task<IReadOnlyList<Food>> ForUser(UserId userId, string? search = null, int limit = 200, CancellationToken ct = default);

    /// <summary>Those of these foods that still exist and are the user's.</summary>
    Task<IReadOnlyList<Food>> WithIds(UserId userId, IReadOnlyCollection<FoodId> ids, CancellationToken ct = default);

    /// <summary>The user's copy of a food from an outside source, if they already have one.</summary>
    Task<Food?> ByExternalId(UserId userId, FoodSource source, string externalId, CancellationToken ct = default);

    /// <summary>The user's foods with this barcode (normally one; older copies may share it).</summary>
    Task<IReadOnlyList<Food>> ByBarcode(UserId userId, string code, CancellationToken ct = default);

    /// <summary>The user's copies of these outside foods (those they have).</summary>
    Task<IReadOnlyList<Food>> WithExternalIds(UserId userId, FoodSource source, IReadOnlyCollection<string> externalIds, CancellationToken ct = default);
}
