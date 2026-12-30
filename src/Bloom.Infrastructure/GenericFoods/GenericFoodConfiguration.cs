using Bloom.Infrastructure.Persistence.EntityFramework.Configuration.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Bloom.Infrastructure.GenericFoods;

public sealed class GenericFoodConfiguration : IEntityTypeConfiguration<GenericFood>
{
    public void Configure(EntityTypeBuilder<GenericFood> builder)
    {
        builder.ToTable("GenericFoods");
        builder.HasKey(f => f.Id);
        builder.Property(f => f.Id).HasMaxLength(GenericFood.MaxIdLength).ValueGeneratedNever();
        builder.Property(f => f.Dataset).HasMaxLength(GenericFood.MaxDatasetLength).IsRequired();
        builder.Property(f => f.Name).HasMaxLength(GenericFood.MaxNameLength).IsRequired();
        builder.Property(f => f.LocalName).HasMaxLength(GenericFood.MaxNameLength);
        builder.Property(f => f.Synonyms).HasMaxLength(GenericFood.MaxSynonymsLength);
        foreach (var p in new[] { nameof(GenericFood.Kcal), nameof(GenericFood.ProteinG), nameof(GenericFood.CarbsG), nameof(GenericFood.FatG), nameof(GenericFood.FibreG) })
            builder.Property(p).HasPrecision(8, 2);
        builder.Property(f => f.Other).HasConversion(NutrientColumns.OtherConverter, NutrientColumns.OtherComparer).HasColumnType("jsonb").HasDefaultValueSql("'{}'::jsonb").IsRequired();
        builder.ComplexCollection(f => f.Portions, p => p.ToJson());
        builder.HasIndex(f => f.Dataset);
        // Search matches `ILIKE '%word%'` on either name; an OR only uses an index when both sides have one (#273).
        builder.HasIndex(f => f.Name).HasMethod("gin").HasOperators("gin_trgm_ops");
        builder.HasIndex(f => f.LocalName).HasMethod("gin").HasOperators("gin_trgm_ops");
    }
}
