using Bloom.Domain.Shared.ValueObjects;

namespace Bloom.Domain.Shared;

/// <summary>
/// The invariants of supersets and circuits, shared by the template and the logged workout: a group has at
/// least two exercises, they sit next to each other, and their positions run 1..n in exercise order.
/// </summary>
public static class ExerciseGroups
{
    public static void EnsureValid(IEnumerable<(int Order, ExerciseGroup? Group)> exercises)
    {
        var ordered = exercises
            .Select((e, index) => (e.Order, e.Group, Index: index))
            .OrderBy(e => e.Order)
            .ThenBy(e => e.Index)
            .ToList();

        var closed = new HashSet<string>();
        string? open = null;
        var next = 1;

        foreach (var (_, group, _) in ordered)
        {
            if (group is null)
            {
                Close();
                continue;
            }

            if (group.Letter != open)
            {
                Close();
                if (closed.Contains(group.Letter))
                    throw new ArgumentException($"Group {group.Letter} must be one run of neighbouring exercises.");
                open = group.Letter;
                next = 1;
            }

            if (group.Position != next)
                throw new ArgumentException($"Group {group.Letter} positions must run 1, 2, 3... in exercise order.");
            next++;
        }

        Close();

        void Close()
        {
            if (open is null) return;
            if (next < 3)
                throw new ArgumentException($"Group {open} needs at least two exercises.");
            closed.Add(open);
            open = null;
        }
    }
}
