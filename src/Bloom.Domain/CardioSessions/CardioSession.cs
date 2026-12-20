using Bloom.Domain.CardioSessions.ValueObjects;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.CardioSessions;

public readonly record struct CardioSessionId(Guid Value) : IEntityId;

/// <summary>
/// A run, ride or swim built from steps (#350). Without a date it is a reusable session a plan can schedule;
/// with one it is that day's session. Gym cardio inside a lifting template keeps its sets and is not this.
/// </summary>
public class CardioSession : AggregateRoot<CardioSessionId>
{
    public const int MaxNameLength = 100;
    public const int MaxBlocks = 30;

    public UserId UserId { get; private set; }
    public string Name { get; private set; } = string.Empty;
    public CardioSport Sport { get; private set; }
    public DateOnly? Date { get; private set; }
    public IReadOnlyList<CardioBlock> Blocks => _blocks.AsReadOnly();

    private readonly List<CardioBlock> _blocks = [];

    private CardioSession() { }

    private CardioSession(CardioSessionId id, UserId userId) : base(id) => UserId = userId;

    /// <summary>The id comes from the client, so saving the same session twice (an offline retry) never duplicates it.</summary>
    public static CardioSession Create(Guid id, UserId userId, string name, CardioSport sport, DateOnly? date, IEnumerable<CardioBlock> blocks)
    {
        var session = new CardioSession(EntityId.New<CardioSessionId>(id), userId);
        session.Change(name, sport, date, blocks);
        return session;
    }

    public void Change(string name, CardioSport sport, DateOnly? date, IEnumerable<CardioBlock> blocks)
    {
        Name = name.Trim();
        Sport = sport;
        Date = date;
        _blocks.Clear();
        _blocks.AddRange(blocks);
        ValidateState();
    }

    /// <summary>Time from the steps' lengths; a distance step takes its target pace, else <paramref name="fallbackSecondsPerKm"/>, else it adds no time.</summary>
    public int TotalSeconds(int? fallbackSecondsPerKm) => (int)Math.Round(Steps().Sum(s => StepSeconds(s, fallbackSecondsPerKm) ?? 0));

    /// <summary>Distance from the steps' lengths; a time step takes its target pace, else <paramref name="fallbackSecondsPerKm"/>, else it adds no distance.</summary>
    public int TotalMeters(int? fallbackSecondsPerKm) => (int)Math.Round(Steps().Sum(s => StepMeters(s, fallbackSecondsPerKm) ?? 0));

    private IEnumerable<CardioStep> Steps() => _blocks.SelectMany(b => b.Unrolled());

    // A swim's pace is per 100 m, a run's and ride's per km.
    private double PaceMetres => Sport == CardioSport.Swim ? 100 : 1000;

    private double? StepSeconds(CardioStep s, int? fallback)
    {
        if (s.EndsBy == StepEnd.Time) return s.Amount;
        var pace = s.Target == TargetKind.Pace ? s.TargetValue : Sport == CardioSport.Swim ? null : fallback;
        return pace is null ? null : s.Amount / PaceMetres * pace;
    }

    private double? StepMeters(CardioStep s, int? fallback)
    {
        if (s.EndsBy == StepEnd.Distance) return s.Amount;
        var pace = s.Target == TargetKind.Pace ? s.TargetValue : Sport == CardioSport.Swim ? null : fallback;
        return pace is null ? null : s.Amount / (double)pace * PaceMetres;
    }

    public override void ValidateState()
    {
        if (Name.Length is 0 or > MaxNameLength) throw new ArgumentException($"A session needs a name of at most {MaxNameLength} characters.");
        if (!Enum.IsDefined(Sport)) throw new ArgumentException("Unknown sport.");
        if (_blocks.Count is 0 or > MaxBlocks) throw new ArgumentException($"A session has 1 to {MaxBlocks} blocks.");
    }
}
