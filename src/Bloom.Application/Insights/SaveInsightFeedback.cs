using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Insights;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Insights;

/// <param name="Low">Bottom of the interval the insight has now, as <see cref="InsightData.Low"/>.</param>
/// <param name="Step">As <see cref="InsightData.Step"/>.</param>
public sealed record InsightDismissal(double Low, double High, double? Step);

/// <param name="Useful">Null: not said.</param>
/// <param name="Dismissal">Null: not dismissed (any more).</param>
public sealed record SaveInsightFeedbackInput(string Outcome, string Predictor, bool? Useful, InsightDismissal? Dismissal);

public sealed record SaveInsightFeedbackOutput;

/// <summary>Keeps whether someone finds an insight useful or dismissed it (#91). Replaces what they said before.</summary>
public class SaveInsightFeedback(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<SaveInsightFeedbackInput, SaveInsightFeedbackOutput>
{
    public async Task<SaveInsightFeedbackOutput> Execute(SaveInsightFeedbackInput input, CancellationToken ct = default)
    {
        var found = await uow.Repo<IUserRepository>().ById(currentUser.UserId);
        if (!found.HasValue) throw new UserNotFoundException($"User not found | Id: {currentUser.UserId.Value}");
        // Only what the engine can say something about: nothing else is worth keeping.
        if (!GetAssociations.IsInsight(input.Outcome, input.Predictor)) throw new BloomGeneralException("There is no such insight.");
        if (input.Dismissal is { } d && !(double.IsFinite(d.Low) && double.IsFinite(d.High) && d.Low <= d.High && d.Step is null or > 0))
            throw new BloomGeneralException("A dismissal needs the insight's interval.");

        var repo = uow.Repo<IInsightFeedbackRepository>();
        var feedback = (await repo.ForUser(currentUser.UserId, ct)).SingleOrDefault(f => f.Outcome == input.Outcome && f.Predictor == input.Predictor)
            ?? InsightFeedback.Create(currentUser.UserId, input.Outcome, input.Predictor);
        feedback.Rate(input.Useful);
        if (input.Dismissal is { } dismissal) feedback.Dismiss(dismissal.Low / (dismissal.Step ?? 1), dismissal.High / (dismissal.Step ?? 1));
        else feedback.Restore();
        await repo.Save(feedback);
        await uow.Do(ct);
        return new SaveInsightFeedbackOutput();
    }
}
