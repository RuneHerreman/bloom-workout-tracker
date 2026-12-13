using Bloom.Application.Contracts.Ports;

namespace UnitTests.Application.Mocks;

public sealed class FakeMealIdeas : IMealIdeas
{
    public List<MealIdea> Ideas { get; } = [];

    public Task<IReadOnlyList<MealIdea>> For(MealOccasion occasion, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<MealIdea>>(Ideas.Where(i => i.Occasion == occasion).ToList());
}
