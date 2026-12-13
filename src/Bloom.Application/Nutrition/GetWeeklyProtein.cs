using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Body;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Users;
using Bloom.Domain.Users.ValueObjects;

namespace Bloom.Application.Nutrition;

/// <param name="Today">The client's date.</param>
public sealed record GetWeeklyProteinInput(DateOnly Today);

/// <param name="GramsPerKg">Null without a weigh-in or a complete day this week, or when switched off.</param>
public sealed record GetWeeklyProteinOutput(decimal? GramsPerKg);

/// <summary>The past week's protein a day per kg of body weight (#134), over the complete days before today.</summary>
public class GetWeeklyProtein(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<GetWeeklyProteinInput, GetWeeklyProteinOutput>
{
    public async Task<GetWeeklyProteinOutput> Execute(GetWeeklyProteinInput input, CancellationToken ct = default)
    {
        var none = new GetWeeklyProteinOutput(null);
        var user = await uow.Repo<IUserRepository>().ById(currentUser.UserId);
        if (!user.HasValue) return none;
        var p = user.Value.Preferences;
        if (!p.NutritionModule || !p.Insights || p.MutedInsightTopics.Contains(InsightTopic.Nutrition)) return none;

        // Today is still being eaten.
        var days = (await uow.Repo<IFoodDayRepository>().ForUser(currentUser.UserId, input.Today.AddDays(-7), input.Today.AddDays(-1), ct))
            .Where(d => d.Status == FoodDayStatus.Complete && d.Entries.Count > 0).ToList();
        if (days.Count == 0) return none;
        var weighIns = await uow.Repo<IBodyMeasurementRepository>().ForUser(currentUser.UserId, input.Today.AddDays(-365), input.Today, ct);
        if (weighIns.LastOrDefault() is not { } latest) return none;

        return new GetWeeklyProteinOutput(Math.Round(days.Average(d => d.Totals.ProteinG) / latest.WeightKg, 1));
    }
}
