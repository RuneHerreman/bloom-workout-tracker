namespace Bloom.Application.Strava;

public enum StravaEventAspect
{
    Create,
    Update,
    Delete,
}

public static class StravaEventAspects
{
    public static bool TryParse(string? value, out StravaEventAspect aspect)
    {
        aspect = default;
        return Enum.TryParse(value, ignoreCase: true, out aspect) && Enum.IsDefined(aspect);
    }
}
