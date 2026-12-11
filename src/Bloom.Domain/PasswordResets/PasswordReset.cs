using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.PasswordResets;

public readonly record struct PasswordResetId(Guid Value) : IEntityId;

/// <summary>
/// An open request to choose a new password (#155). At most one per user: asking again replaces the link, and using it
/// removes it. Only a hash of the link's secret is kept.
/// </summary>
public class PasswordReset : AggregateRoot<PasswordResetId>
{
    public static readonly TimeSpan Lifetime = TimeSpan.FromHours(1);

    public UserId UserId { get; private set; }
    public string SecretHash { get; private set; } = string.Empty;
    /// <summary>Which password the link replaces, so one changed some other way voids it.</summary>
    public string PasswordStamp { get; private set; } = string.Empty;
    public DateTime ExpiresAt { get; private set; }

    private PasswordReset() { }

    private PasswordReset(PasswordResetId id, UserId userId) : base(id) => UserId = userId;

    public static PasswordReset Create(UserId userId, string secretHash, string passwordStamp, DateTime now)
    {
        var reset = new PasswordReset(EntityId.New<PasswordResetId>(), userId);
        reset.Renew(secretHash, passwordStamp, now);
        return reset;
    }

    /// <summary>A new link; the one before stops working.</summary>
    public void Renew(string secretHash, string passwordStamp, DateTime now)
    {
        SecretHash = secretHash;
        PasswordStamp = passwordStamp;
        ExpiresAt = now + Lifetime;
        ValidateState();
    }

    public bool IsUsable(string passwordStamp, DateTime now) => now < ExpiresAt && PasswordStamp == passwordStamp;

    public override void ValidateState()
    {
        Asserts.EnsureNotEmpty(UserId);
        Asserts.EnsureNotEmpty(SecretHash);
        Asserts.EnsureNotEmpty(PasswordStamp);
    }
}
