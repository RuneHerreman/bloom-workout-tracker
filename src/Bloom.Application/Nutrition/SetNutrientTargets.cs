using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Nutrition;

/// <param name="Key">A nutrient from the catalog, not energy or a macro.</param>
/// <param name="Min">Your goal: aim for at least this much.</param>
/// <param name="Max">Your limit: stay under this.</param>
/// <param name="Off">No target for this nutrient at all.</param>
public sealed record NutrientTargetChange(string Key, decimal? Min, decimal? Max, bool Off);

/// <param name="Nutrients">Every nutrient you set yourself; the others follow the reference values. Empty resets all.</param>
/// <param name="From">The client's date: applies from this day on, earlier days keep theirs. Null = today (UTC).</param>
public sealed record SetNutrientTargetsInput(IReadOnlyList<NutrientTargetChange> Nutrients, DateOnly? From = null);

public sealed record SetNutrientTargetsOutput(NutrientTargetsData Targets);

/// <summary>Your own goals and limits for nutrients, in place of the reference values, from a day on.</summary>
public class SetNutrientTargets(IUnitOfWork uow, ICurrentUser currentUser, TimeProvider time, ILogger<SetNutrientTargets> logger)
    : IUseCase<SetNutrientTargetsInput, SetNutrientTargetsOutput>
{
    public async Task<SetNutrientTargetsOutput> Execute(SetNutrientTargetsInput input, CancellationToken ct = default)
    {
        var from = input.From ?? DateOnly.FromDateTime(time.GetUtcNow().UtcDateTime);
        NutritionInput.Date(from);
        if (input.Nutrients.Select(n => n.Key).Distinct(StringComparer.Ordinal).Count() != input.Nutrients.Count)
            throw new InvalidNutritionException("One target per nutrient.");
        List<NutrientOverride> overrides;
        try
        {
            overrides = input.Nutrients.Select(n => NutrientOverride.Create(n.Key, n.Min, n.Max, n.Off)).ToList();
        }
        catch (ArgumentException e)
        {
            throw new InvalidNutritionException(e.Message);
        }

        var user = await NutrientTargetsResolver.User(uow, currentUser.UserId);
        var repo = uow.Repo<INutritionTargetsRepository>();
        var targets = await repo.ForUser(user.Id, ct)
            ?? throw new InvalidNutritionException("Set your calorie targets first.");
        targets.SetNutrients(from, overrides);
        await repo.Save(targets);
        await uow.Do(ct);

        logger.LogInformation("Nutrient targets set | User: {UserId} | Own: {Count}", user.Id, overrides.Count);
        return new SetNutrientTargetsOutput(await NutrientTargetsResolver.Resolve(uow, user, targets.On(from), from, ct));
    }
}
