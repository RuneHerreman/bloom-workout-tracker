namespace Bloom.Application.Contracts.Ports;

/// <summary>Reads "2 eggs and a slice of toast" into what was eaten and how much (#135).</summary>
public interface IMealTextParser
{
    IReadOnlyList<MealTextPart> Parse(string text);
}

/// <param name="Text">The part as written.</param>
/// <param name="Name">The food's name, without the amount.</param>
/// <param name="Quantity">How many, or how much in <paramref name="Unit"/>; null when not said.</param>
/// <param name="Unit">"g" or "ml", or a portion word in the singular ("slice", "cup"); null when not said.</param>
/// <param name="Size">"small" or "large" when the part says so ("mini paprika", "grande pomme"); the word is not in <paramref name="Name"/>.</param>
/// <param name="With">When the part is followed by "with"/"met"/"avec"/"mit" and another food: both names as one phrase ("koffie melk"),
/// to try as one food before the two apart ("koffie met melk" is a coffee with milk, #277).</param>
/// <param name="WithText">The two parts as written, with the joining word.</param>
public sealed record MealTextPart(string Text, string Name, decimal? Quantity, string? Unit, string? Size = null, string? With = null, string? WithText = null);
