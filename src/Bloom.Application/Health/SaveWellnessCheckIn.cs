using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Health;
using Bloom.Domain.Users;
using Bloom.Domain.Users.ValueObjects;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Health;

/// <param name="Date">The client's date. Answering twice on a day replaces the first answers.</param>
public sealed record SaveWellnessCheckInInput(DateOnly Date, int Fatigue, int SleepQuality, int Soreness, int Stress, int Mood);

public sealed record SaveWellnessCheckInOutput(int Score);

/// <summary>Stores the pre-session readiness check-in (#89).</summary>
public class SaveWellnessCheckIn(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<SaveWellnessCheckInInput, SaveWellnessCheckInOutput>
{
    public async Task<SaveWellnessCheckInOutput> Execute(SaveWellnessCheckInInput input, CancellationToken ct = default)
    {
        var userId = currentUser.UserId;
        var user = await uow.Repo<IUserRepository>().ById(userId);
        if (!user.HasValue)
            throw new UserNotFoundException($"User not found | Id: {userId.Value}");
        if (!user.Value.Preferences.TrainingScienceModule || user.Value.Preferences.ReadinessCheckIn == PromptFrequency.Never)
            throw new HealthDataOffException("The readiness check-in is turned off in Settings.");
        HealthIngest.ValidateDate(input.Date);

        var repo = uow.Repo<IWellnessCheckInRepository>();
        var checkIn = (await repo.ForUser(userId, input.Date, input.Date, ct)).SingleOrDefault();
        try
        {
            if (checkIn is null)
                checkIn = WellnessCheckIn.Create(userId, input.Date, input.Fatigue, input.SleepQuality, input.Soreness, input.Stress, input.Mood);
            else
                checkIn.Answer(input.Fatigue, input.SleepQuality, input.Soreness, input.Stress, input.Mood);
        }
        catch (ArgumentException e)
        {
            throw new InvalidHealthRecordException(e.Message);
        }
        await repo.Save(checkIn);
        await uow.Do(ct);
        return new SaveWellnessCheckInOutput(checkIn.Score);
    }
}
