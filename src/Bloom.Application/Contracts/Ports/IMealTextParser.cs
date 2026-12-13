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
public sealed record MealTextPart(string Text, string Name, decimal? Quantity, string? Unit);
