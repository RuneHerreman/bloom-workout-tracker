namespace Bloom.Application.Contracts;

public sealed record UserData
{
    public Guid Id { get; init; }
    public string Email { get; init; } = string.Empty;
    public string Username { get; init; } = string.Empty;
    public string FirstName { get; init; } = string.Empty;
    public string LastName { get; init; } = string.Empty;
    public decimal Weight { get; init; }
    public int Height { get; init; }
    public int ActiveDays { get; init; }
    public DateOnly BirthDate { get; init; }
    public string? TechnicalPoints { get; init; }
    public List<string> Gear { get; init; } = [];
    /// <summary>Picked gear icons by item name.</summary>
    public Dictionary<string, string> GearIcons { get; init; } = [];
    public Dictionary<string, int> GearLimits { get; init; } = [];
    public bool ShowOnLeaderboard { get; init; } = true;
    /// <summary>"Male", "Female" or null.</summary>
    public string? Sex { get; init; }
}
