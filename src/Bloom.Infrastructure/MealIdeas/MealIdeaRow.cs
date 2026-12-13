using Bloom.Application.Contracts.Ports;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Bloom.Infrastructure.MealIdeas;

/// <summary>Reference data, not part of the domain: a common meal mined by <see cref="MealIdeaImporter"/>.</summary>
public sealed class MealIdeaRow
{
    public int Id { get; init; }
    public MealOccasion Occasion { get; init; }
    public int Count { get; init; }
    /// <summary>The foods with their grams and per 100 g values, as JSON.</summary>
    public required string Foods { get; init; }
}

public sealed class MealIdeaConfiguration : IEntityTypeConfiguration<MealIdeaRow>
{
    public void Configure(EntityTypeBuilder<MealIdeaRow> builder)
    {
        builder.ToTable("MealIdeas");
        builder.HasKey(i => i.Id);
        builder.Property(i => i.Foods).HasColumnType("jsonb").IsRequired();
        builder.HasIndex(i => i.Occasion);
    }
}
