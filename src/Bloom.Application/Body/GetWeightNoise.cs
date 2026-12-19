using Bloom.Application.Contracts.Ports;
using Bloom.Application.Insights;
using Bloom.Domain.Body;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Body;

public sealed record GetWeightNoiseInput(DateOnly Today);

/// <param name="ThresholdKg">A weight change beyond this is a clear change (#327). Null when there is nothing to say: Insights off or fewer than 8 weigh-ins in 90 days.</param>
public sealed record GetWeightNoiseOutput(double? ThresholdKg);

/// <summary>How big a body weight change has to be to stand out from the person's day-to-day noise (#327). Same maths as the weekly review.</summary>
public class GetWeightNoise(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<GetWeightNoiseInput, GetWeightNoiseOutput>
{
    public async Task<GetWeightNoiseOutput> Execute(GetWeightNoiseInput input, CancellationToken ct = default)
    {
        if (input.Today.Year is < 2000 or > 9000) throw new BloomGeneralException("'today' must be today's date.");
        var user = await uow.Repo<IUserRepository>().ById(currentUser.UserId);
        if (!user.HasValue) throw new UserNotFoundException($"User not found | Id: {currentUser.UserId.Value}");
        if (user.Value.Preferences is not { TrainingScienceModule: true, Insights: true }) return new GetWeightNoiseOutput(null);

        var from = input.Today.AddDays(-NoiseFloor.WindowDays);
        var weighIns = await uow.Repo<IBodyMeasurementRepository>().ForUser(currentUser.UserId, from, input.Today, ct);
        var error = NoiseFloor.TypicalError(weighIns.Select(b => new NoiseReading(b.Date, (double)b.WeightKg)), input.Today);
        return new GetWeightNoiseOutput(error is null ? null : Math.Round(NoiseFloor.Threshold(error.Value), 2));
    }
}
