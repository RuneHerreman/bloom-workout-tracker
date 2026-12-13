using Bloom.Application.Contracts.Ports;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.LoggedWorkouts;

public sealed record ConfirmSetHeartRatePeaksInput(Guid LoggedWorkoutId, IReadOnlyList<SetHeartRatePeak> Peaks);

/// <summary>
/// Saves which peak of a workout's recording belongs to which set (what you confirmed on the heart-rate chart).
/// The whole list replaces the last one; an empty list forgets them.
/// </summary>
public class ConfirmSetHeartRatePeaks(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<ConfirmSetHeartRatePeaksInput>
{
    public const int MaxPeaks = 300;

    public async Task Execute(ConfirmSetHeartRatePeaksInput input, CancellationToken ct = default)
    {
        if (input.Peaks.Count > MaxPeaks) throw new BloomGeneralException($"At most {MaxPeaks} peaks.");
        var repo = uow.Repo<ILoggedWorkoutRepository>();
        var workout = await repo.ById(new LoggedWorkoutId(input.LoggedWorkoutId));
        if (!workout.HasValue || workout.Value.UserId != currentUser.UserId)
            throw new LoggedWorkoutNotFoundException("That workout was not found.");
        // A peak outside the recording or on a set that doesn't exist is the caller's mistake: a 400.
        try { if (!workout.Value.ConfirmSetPeaks(input.Peaks)) return; }
        catch (Exception ex) when (ex is ArgumentException or InvalidOperationException) { throw new BloomGeneralException(ex.Message); }
        await repo.Save(workout.Value);
        await uow.Do(ct);
    }
}
