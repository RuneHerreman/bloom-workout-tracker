using Bloom.Domain.Users;

namespace Bloom.Domain.Health;

/// <summary>What every per-day health record has in common; lets <see cref="HealthSourcePriority"/> work on any of them.</summary>
public interface IHealthRecord
{
    UserId UserId { get; }
    DateOnly Date { get; }
    HealthDataSource Source { get; }
    DateTime UpdatedAt { get; }
}
