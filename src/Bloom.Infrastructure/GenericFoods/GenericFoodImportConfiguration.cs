using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Bloom.Infrastructure.GenericFoods;

public sealed class GenericFoodImportConfiguration : IEntityTypeConfiguration<GenericFoodImport>
{
    public void Configure(EntityTypeBuilder<GenericFoodImport> builder)
    {
        builder.ToTable("GenericFoodImports");
        builder.HasKey(i => i.File);
        builder.Property(i => i.File).HasMaxLength(GenericFoodImport.MaxFileLength);
    }
}
