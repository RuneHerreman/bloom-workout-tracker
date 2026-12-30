using Bloom.Application.Contracts.Ports;
using Bloom.Application.SickDays;
using Bloom.Domain.Health;
using Bloom.Domain.Users;
using Bloom.Domain.Users.ValueObjects;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Health;

/// <param name="Date">The client's date.</param>
public sealed record GetSessionReadinessInput(DateOnly Date);

/// <param name="Low">Hold the weights today: clearly below your own normal, in the measurements or in the check-in.</param>
/// <param name="Reasons">Why, in words; empty when not low.</param>
/// <param name="CheckedIn">Today's check-in was already answered, so there's no need to ask again.</param>
public sealed record GetSessionReadinessOutput(bool Low, IReadOnlyList<string> Reasons, bool CheckedIn);

/// <summary>
/// Whether to hold back in the session about to start (#89): objective readiness (#88) and today's check-in. Only what is
/// switched on counts, and without a check-in only the measurements do.
/// </summary>
public class GetSessionReadiness(IUnitOfWork uow, ICurrentUser currentUser, ReadinessOptions options)
    : IUseCase<GetSessionReadinessInput, GetSessionReadinessOutput>
{
    public async Task<GetSessionReadinessOutput> Execute(GetSessionReadinessInput input, CancellationToken ct = default)
    {
        if (input.Date < DateOnly.MinValue.AddDays(ReadinessMath.WindowDays))
            throw new InvalidHealthRecordException("That date is too early.");
        var userId = currentUser.UserId;
        var found = await uow.Repo<IUserRepository>().ById(userId);
        if (!found.HasValue)
            throw new UserNotFoundException($"User not found | Id: {userId.Value}");
        var p = found.Value.Preferences;
        if (!p.TrainingScienceModule) return new GetSessionReadinessOutput(false, [], false);

        IReadOnlyList<WellnessCheckIn> checkIns = p.ReadinessCheckIn == PromptFrequency.Never
            ? []
            : await uow.Repo<IWellnessCheckInRepository>().ForUser(userId, input.Date.AddDays(-WellnessNorm.WindowDays), input.Date, ct);
        var today = checkIns.SingleOrDefault(c => c.Date == input.Date);
        if (!p.AdjustedWeightSuggestions) return new GetSessionReadinessOutput(false, [], today is not null);

        var sick = await SickDaySet.Of(uow, found.Value, ct);
        var felt = today is null ? null : WellnessNorm.BelowNormal(today, [.. checkIns.Where(c => c.Date < input.Date && !sick.Contains(c.Date))]);
        var measured = p.HealthDataModule ? await GetReadiness.For(uow, userId, input.Date, options, sick, ct) : null;
        if (felt is null && measured?.State != "Low") return new GetSessionReadinessOutput(false, [], today is not null);

        // One measurement off isn't enough to hold back on its own, but it does explain a bad check-in.
        List<string> reasons = measured?.State is "Low" or "Reduced" ? [.. measured.Reasons] : [];
        if (felt is not null) reasons.Add(felt);
        return new GetSessionReadinessOutput(true, reasons, today is not null);
    }
}
