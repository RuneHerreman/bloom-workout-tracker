namespace Bloom.Application.Contracts.Ports;

/// <summary>
/// The other words for a food someone types, in the languages Bloom knows ("banaan" is "banana"; "chicken" is also "kip"),
/// so a search finds your own foods whatever language they were saved in.
/// </summary>
public interface IFoodWords
{
    /// <summary>Other spellings of the text to look for besides the text itself; empty when nothing is known.</summary>
    IReadOnlyList<string> Variants(string text, string? language);
}
