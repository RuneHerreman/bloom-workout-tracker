using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.Insights;

public readonly record struct InsightFeedbackId(Guid Value) : IEntityId;

/// <summary>
/// What someone thinks of one insight (#91): whether it's useful, and whether they dismissed it. An insight is worked out
/// anew every time, so it is known by what it compares: an outcome and a predictor. One per user and insight.
/// </summary>
public class InsightFeedback : AggregateRoot<InsightFeedbackId>
{
    public const int MaxKeyLength = 64;

    public UserId UserId { get; private set; }
    public string Outcome { get; private set; } = null!;
    public string Predictor { get; private set; } = null!;
    /// <summary>Null when not said.</summary>
    public bool? Useful { get; private set; }
    /// <summary>The bottom of the interval the insight had when it was dismissed, for one unit of the predictor; null when it isn't.</summary>
    public double? DismissedLow { get; private set; }
    public double? DismissedHigh { get; private set; }
    public DateTime UpdatedAt { get; private set; }

    private InsightFeedback() { }

    private InsightFeedback(InsightFeedbackId id, UserId userId, string outcome, string predictor) : base(id)
    {
        UserId = userId;
        Outcome = outcome;
        Predictor = predictor;
        UpdatedAt = DateTime.UtcNow;
    }

    public static InsightFeedback Create(UserId userId, string outcome, string predictor)
    {
        var feedback = new InsightFeedback(EntityId.New<InsightFeedbackId>(), userId, outcome, predictor);
        feedback.ValidateState();
        return feedback;
    }

    public void Rate(bool? useful)
    {
        Useful = useful;
        UpdatedAt = DateTime.UtcNow;
    }

    /// <summary>Hides the insight for as long as its effect stays inside this interval.</summary>
    public void Dismiss(double low, double high)
    {
        DismissedLow = low;
        DismissedHigh = high;
        UpdatedAt = DateTime.UtcNow;
        ValidateState();
    }

    public void Restore()
    {
        DismissedLow = DismissedHigh = null;
        UpdatedAt = DateTime.UtcNow;
    }

    /// <summary>Dismissed, and the effect hasn't moved out of the interval it had then.</summary>
    public bool Hides(double effect) => DismissedLow is { } low && DismissedHigh is { } high && effect >= low && effect <= high;

    public override void ValidateState()
    {
        Asserts.EnsureNotEmpty(UserId);
        Asserts.EnsureTrue(Outcome.Length is > 0 and <= MaxKeyLength);
        Asserts.EnsureTrue(Predictor.Length is > 0 and <= MaxKeyLength);
        if (DismissedLow is { } low && DismissedHigh is { } high)
            Asserts.EnsureTrue(double.IsFinite(low) && double.IsFinite(high) && low <= high);
    }
}
