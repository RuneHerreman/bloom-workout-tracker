using Bloom.Domain.CardioSessions;
using Bloom.Domain.Users;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Configuration.Domain;

public class CardioSessionConfiguration : IEntityTypeConfiguration<CardioSession>
{
    public void Configure(EntityTypeBuilder<CardioSession> builder)
    {
        builder.ToTable("CardioSessions");

        builder.HasKey(s => s.Id);
        builder.Property(s => s.Id).ValueGeneratedNever();

        builder.Property(s => s.UserId).IsRequired();
        builder.Property(s => s.Name).IsRequired().HasMaxLength(CardioSession.MaxNameLength);
        builder.Property(s => s.Sport).IsRequired();
        builder.Property(s => s.Date);

        builder.OwnsMany(s => s.Blocks, b =>
        {
            b.ToJson();
            b.Property(x => x.Repeats);
            b.OwnsMany(x => x.Steps, st =>
            {
                st.Property(x => x.Kind);
                st.Property(x => x.EndsBy);
                st.Property(x => x.Amount);
                st.Property(x => x.Target);
                st.Property(x => x.TargetValue);
            });
        });

        builder.HasIndex(s => new { s.UserId, s.Date });

        builder.HasOne<User>()
            .WithMany()
            .HasForeignKey(s => s.UserId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
