using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;

namespace Bloom.Application.Nutrition;

public sealed record GetNutritionTargetsInput;

/// <param name="Targets">Null until targets were set.</param>
public sealed record GetNutritionTargetsOutput(NutritionTargetsData? Targets);

/// <summary>Your daily calorie and macro targets, if you set them.</summary>
public class GetNutritionTargets(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<GetNutritionTargetsInput, GetNutritionTargetsOutput>
{
    public async Task<GetNutritionTargetsOutput> Execute(GetNutritionTargetsInput input, CancellationToken ct = default)
    {
        var targets = await uow.Repo<INutritionTargetsRepository>().ForUser(currentUser.UserId, ct);
        return new GetNutritionTargetsOutput(targets?.ToData());
    }
}
