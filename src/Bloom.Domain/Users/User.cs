using Bloom.Domain.Shared;
using Bloom.Domain.Users.DomainEvents;
using Bloom.Domain.Users.ValueObjects;

namespace Bloom.Domain.Users;

public readonly record struct UserId(Guid Value) : IEntityId;

public class User : AggregateRoot<UserId>
{
    public Email Email { get; private set; } = null!; // set by EF or the factory
    /// <summary>What others see on the leaderboard; null until one is picked.</summary>
    public Username? Username { get; private set; }
    public HashedPassword HashedPassword { get; private set; } = null!; // set by EF or the factory
    /// <summary>Empty until filled in.</summary>
    public string FirstName { get; private set; } = string.Empty;
    /// <summary>Empty until filled in.</summary>
    public string LastName { get; private set; } = string.Empty;
    /// <summary>Kg; null until something needs it and the user gives it. The same goes for height (cm) and birth date.</summary>
    public decimal? Weight { get; private set; }
    public int? Height { get; private set; }
    /// <summary>The weekly training goal in days; 0 until one is picked.</summary>
    public int ActiveDays { get; private set; }
    public DateOnly? BirthDate { get; private set; }
    public string? TechnicalPoints { get; private set; }
    public List<string> Gear { get; private set; } = [];
    /// <summary>
    /// Icons the user picked for gear items, by item name (see <see cref="GearKinds"/>).
    /// Items without an entry get an icon guessed from their name.
    /// </summary>
    public Dictionary<string, string> GearIcons { get; private set; } = [];
    /// <summary>
    /// After how many kilometres a gear item is due for replacement, by item name; 0 means never.
    /// Items without an entry have the usual limit of their kind (running shoes) or none.
    /// </summary>
    public Dictionary<string, int> GearLimits { get; private set; } = [];
    public const int MaxGearLimitKm = 100_000;
    /// <summary>Whether other users can see this user on the monthly leaderboard. Opt-in, and only with a username.</summary>
    public bool ShowOnLeaderboard { get; private set; }
    /// <summary>Optional; only asked for by the macro calculator.</summary>
    public Sex? Sex { get; private set; }
    /// <summary>Which modules, feedback and notifications this user has turned on.</summary>
    public UserPreferences Preferences { get; private set; } = UserPreferences.Default;
    /// <summary>The five heart-rate zones; null until the user sets them. Time in zone per activity follows them.</summary>
    public HeartRateZones? HeartRateZones { get; private set; }

    /// <summary>The IANA time zone ("Europe/Brussels") of the device that last changed the settings; null means UTC.</summary>
    public string? TimeZone { get; private set; }
    public string? Language { get; private set; }
    /// <summary>The day the question about sick days was last answered (#395), so the same unusual nights don't ask again.</summary>
    public DateOnly? SickQuestionAnsweredOn { get; private set; }

    /// <summary>What to call this user, e.g. in an email; empty when they gave neither a name nor a username.</summary>
    public string CallName => string.IsNullOrWhiteSpace(FirstName) ? Username?.Value ?? string.Empty : FirstName;

    private User() { }

    private User(
        UserId id,
        Email email,
        Username? username,
        HashedPassword hashedPassword,
        string firstName,
        string lastName,
        decimal? weight,
        int? height,
        int activeDays,
        DateOnly? birthDate) : base(id)
    {
        Email = email;
        Username = username;
        HashedPassword = hashedPassword;
        FirstName = firstName;
        LastName = lastName;
        Weight = weight;
        Height = height;
        ActiveDays = activeDays;
        BirthDate = birthDate;
    }

    /// <summary>A new account: an email address and a password are all it takes.</summary>
    public static User Register(string email, string hashedPassword) =>
        Create(email, null, hashedPassword, string.Empty, string.Empty, null, null, 0, null);

    public static User Create(
        string email,
        string? username,
        string hashedPassword,
        string firstName,
        string lastName,
        decimal? weight,
        int? height,
        int activeDays,
        DateOnly? birthDate,
        UserId? id = null)
    {
        var user = new User(
            id ?? EntityId.New<UserId>(),
            Email.Create(email),
            UsernameOrNone(username),
            HashedPassword.Create(hashedPassword),
            firstName,
            lastName,
            weight,
            height,
            activeDays,
            birthDate);

        user.ValidateState();
        user.RaiseDomainEvent(new UserRegistered(user.Id));

        return user;
    }

    private static Username? UsernameOrNone(string? username) =>
        string.IsNullOrWhiteSpace(username) ? null : Username.Create(username);

    /// <summary>Full years on that day; null without a birth date.</summary>
    public int? AgeOn(DateOnly day)
    {
        if (BirthDate is not { } born) return null;
        var years = day.Year - born.Year;
        return day < born.AddYears(years) ? years - 1 : years;
    }

    public void AnswerSickQuestion(DateOnly on) => SickQuestionAnsweredOn = on;

    public void UpdateTechnicalPoints(string? technicalPoints)
    {
        TechnicalPoints = technicalPoints;
    }

    public void UpdateGear(List<string> gear)
    {
        Asserts.EnsureTrue(gear.All(g => !string.IsNullOrWhiteSpace(g)));
        Gear = gear;
        // A removed item takes its icon and limit with it.
        if (GearIcons.Keys.Any(k => !gear.Contains(k)))
            GearIcons = GearIcons.Where(kv => gear.Contains(kv.Key)).ToDictionary(kv => kv.Key, kv => kv.Value);
        if (GearLimits.Keys.Any(k => !gear.Contains(k)))
            GearLimits = GearLimits.Where(kv => gear.Contains(kv.Key)).ToDictionary(kv => kv.Key, kv => kv.Value);
        RaiseDomainEvent(new UserUpdated(Id));
    }

    /// <summary>
    /// Picks the icon for one gear item, or clears it (null) to go back to the
    /// guess from its name. Returns false when the user has no such item.
    /// </summary>
    public bool SetGearIcon(string name, string? kind)
    {
        if (kind is not null) Asserts.EnsureTrue(GearKinds.All.Contains(kind));
        if (!Gear.Contains(name)) return false;
        var next = new Dictionary<string, string>(GearIcons);
        if (kind is null) next.Remove(name); else next[name] = kind;
        GearIcons = next;
        RaiseDomainEvent(new UserUpdated(Id));
        return true;
    }

    /// <summary>
    /// Sets after how many kilometres an item is due (0: never), or clears it (null) to go back
    /// to the usual limit of its kind. Returns false when the user has no such item.
    /// </summary>
    public bool SetGearLimit(string name, int? km)
    {
        if (km is not null) Asserts.EnsureTrue(km is >= 0 and <= MaxGearLimitKm);
        if (!Gear.Contains(name)) return false;
        var next = new Dictionary<string, int>(GearLimits);
        if (km is null) next.Remove(name); else next[name] = km.Value;
        GearLimits = next;
        RaiseDomainEvent(new UserUpdated(Id));
        return true;
    }

    /// <summary>Renames one gear item in place, keeping its position. Returns false when the user has no such item.</summary>
    public bool RenameGear(string from, string to)
    {
        Asserts.EnsureTrue(!string.IsNullOrWhiteSpace(to));
        if (!Gear.Contains(from)) return false;
        Gear = Gear.Select(g => g == from ? to : g).Distinct().ToList();
        if (GearIcons.TryGetValue(from, out var kind))
        {
            var icons = new Dictionary<string, string>(GearIcons);
            icons.Remove(from);
            icons[to] = kind;
            GearIcons = icons;
        }
        if (GearLimits.TryGetValue(from, out var limit))
        {
            var limits = new Dictionary<string, int>(GearLimits);
            limits.Remove(from);
            limits[to] = limit;
            GearLimits = limits;
        }
        RaiseDomainEvent(new UserUpdated(Id));
        return true;
    }

    public void SetLeaderboardVisibility(bool showOnLeaderboard)
    {
        if (ShowOnLeaderboard == showOnLeaderboard)
            return;

        ShowOnLeaderboard = showOnLeaderboard;
        EnsureNamedOnLeaderboard();
        RaiseDomainEvent(new UserUpdated(Id));
    }

    /// <summary>Changes the settings present in <paramref name="changes"/>; turning something off never deletes data.</summary>
    public void UpdatePreferences(PreferenceChanges changes)
    {
        var next = Preferences.Apply(changes);
        if (next == Preferences) return;
        Preferences = next;
        RaiseDomainEvent(new UserUpdated(Id));
    }

    /// <summary>Sets the zones, or clears them with null. Activities are recounted in the background.</summary>
    public void SetHeartRateZones(HeartRateZones? zones)
    {
        if (zones is null ? HeartRateZones is null : zones.SameAs(HeartRateZones)) return;
        HeartRateZones = zones;
        RaiseDomainEvent(new UserUpdated(Id));
    }

    public const int MaxTimeZoneLength = 64;
    public const int MaxLanguageLength = 8;

    /// <summary>Remembers the language the person uses Bloom in ("nl", "fr", "de", "en"), for emails. Blank or oversized is ignored.</summary>
    public void SetLanguage(string? language)
    {
        if (string.IsNullOrWhiteSpace(language) || language.Length > MaxLanguageLength || Language == language) return;
        Language = language;
        RaiseDomainEvent(new UserUpdated(Id));
    }

    /// <summary>Remembers where the user is, for emails due at a local time. Blank or oversized ids are ignored.</summary>
    public void SetTimeZone(string? timeZone)
    {
        if (string.IsNullOrWhiteSpace(timeZone) || timeZone.Length > MaxTimeZoneLength || TimeZone == timeZone) return;
        TimeZone = timeZone;
        RaiseDomainEvent(new UserUpdated(Id));
    }

    public void SetSex(Sex? sex)
    {
        if (Sex == sex) return;
        Sex = sex;
        RaiseDomainEvent(new UserUpdated(Id));
    }

    /// <summary>Current weight follows the latest entry in the body log.</summary>
    public void SyncWeight(decimal weightKg)
    {
        Asserts.EnsureGreaterThan(weightKg, 0m);
        Weight = weightKg;
    }

    public void ChangePassword(string newHashedPassword)
    {
        HashedPassword = HashedPassword.Create(newHashedPassword);
    }

    public void UpdateInfo(
        string email,
        string? username,
        string firstName,
        string lastName,
        decimal? weight,
        int? height,
        int activeDays,
        DateOnly? birthDate)
    {
        Email = Email.Create(email);
        Username = UsernameOrNone(username);
        FirstName = firstName;
        LastName = lastName;
        Weight = weight;
        Height = height;
        ActiveDays = activeDays;
        BirthDate = birthDate;

        ValidateState();
        RaiseDomainEvent(new UserUpdated(Id));
    }

    public override void ValidateState()
    {
        Asserts.EnsureNotEmpty(Email);
        Asserts.EnsureNotEmpty(HashedPassword);
        if (Weight is { } weight) Asserts.EnsureGreaterThan(weight, 0m);
        if (Height is { } height) Asserts.EnsureGreaterThan(height, 0);
        Asserts.EnsureNotNegative(ActiveDays);
        Asserts.EnsureLessThan(ActiveDays, 8);
        if (BirthDate is { } born) Asserts.EnsureTrue(born < DateOnly.FromDateTime(DateTime.UtcNow));
        EnsureNamedOnLeaderboard();
    }

    /// <summary>Others see a username there, so there has to be one.</summary>
    private void EnsureNamedOnLeaderboard() => Asserts.EnsureTrue(!ShowOnLeaderboard || Username is not null);
}
