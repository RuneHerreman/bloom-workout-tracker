using Bloom.Application.Contracts;

namespace Bloom.Infrastructure.WebApi.Controllers.Responses;

public record User(
    Guid Id,
    string Email,
    string? Username,
    string FirstName,
    string LastName,
    decimal? Weight,
    int? Height,
    int ActiveDays,
    DateOnly? BirthDate,
    string? TechnicalPoints,
    IReadOnlyList<string> Gear,
    bool ShowOnLeaderboard,
    string? Sex,
    IReadOnlyDictionary<string, string> GearIcons,
    IReadOnlyDictionary<string, int> GearLimits
);

public static class UserExtensions
{
    public static User ToResponse(this UserData data)
    {
        return new User(
            data.Id,
            data.Email,
            data.Username,
            data.FirstName,
            data.LastName,
            data.Weight,
            data.Height,
            data.ActiveDays,
            data.BirthDate,
            data.TechnicalPoints,
            data.Gear,
            data.ShowOnLeaderboard,
            data.Sex,
            data.GearIcons,
            data.GearLimits
        );
    }
}
