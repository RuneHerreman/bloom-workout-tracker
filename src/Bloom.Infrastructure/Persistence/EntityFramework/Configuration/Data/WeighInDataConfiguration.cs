using Bloom.Application.Contracts;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Configuration.Data;

public class WeighInDataConfiguration : IEntityTypeConfiguration<WeighInData>
{
    public void Configure(EntityTypeBuilder<WeighInData> builder)
    {
        builder.ToTable("BodyMeasurements");

        builder.HasKey(w => w.Id);
        builder.Property(w => w.Id).ValueGeneratedNever();
        builder.Property(w => w.WeightKg).HasColumnType("numeric(5,2)");
    }
}
