namespace Bloom.Application.Contracts;

/// <summary>A weigh-in, as far as a bodyweight exercise's total load needs it.</summary>
public sealed record WeighInData
{
    public Guid Id { get; init; }
    public Guid UserId { get; init; }
    public DateOnly Date { get; init; }
    public decimal WeightKg { get; init; }
}
