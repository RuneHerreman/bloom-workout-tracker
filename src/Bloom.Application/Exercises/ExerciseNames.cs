using Bloom.Application.Contracts;

namespace Bloom.Application.Exercises;

/// <summary>Which exercise someone means by a name, for callers that only have words (the MCP tools).</summary>
internal static class ExerciseNames
{
    private const int MaxCandidates = 10;

    /// <summary>Words people add that the catalog leaves out: a "back squat" or "barbell row" is a "Squat" or "Row".</summary>
    private static readonly string[] ImpliedWords = ["back", "barbell"];

    /// <summary>
    /// The exact name; else the name without an implied word; else the only exercise with all the words. Otherwise the
    /// candidates, the ones you've logged first.
    /// </summary>
    public static (ExerciseData? Match, IReadOnlyList<string> Candidates) Find(
        string name, IReadOnlyList<ExerciseData> catalog, HashSet<Guid> logged)
    {
        var words = Words(name);
        if (words.Length == 0) return (null, []);

        ExerciseData? Named(string[] wanted) => catalog
            .Where(e => Words(e.Name).SequenceEqual(wanted))
            // Your own exercise beats the built-in one with the same name.
            .OrderByDescending(e => logged.Contains(e.Id)).ThenByDescending(e => e.OwnerUserId != null)
            .FirstOrDefault();

        var exact = Named(words) ?? Named(words.Where(w => !ImpliedWords.Contains(w)).ToArray());
        if (exact is not null) return (exact, []);

        var containing = catalog.Where(e => words.All(w => Words(e.Name).Any(n => n.StartsWith(w, StringComparison.Ordinal)))).ToList();
        if (containing.Count == 1) return (containing[0], []);

        // Nothing has all the words: offer what shares one.
        var near = containing.Count > 0
            ? containing
            : catalog.Where(e => Words(e.Name).Intersect(words).Any()).ToList();
        return (null, near
            .OrderByDescending(e => logged.Contains(e.Id)).ThenBy(e => e.Name.Length).ThenBy(e => e.Name, StringComparer.OrdinalIgnoreCase)
            .Take(MaxCandidates)
            .Select(e => e.Name)
            .ToList());
    }

    private static string[] Words(string name) =>
        name.ToLowerInvariant().Split([' ', '-', '(', ')', '/'], StringSplitOptions.RemoveEmptyEntries);
}
