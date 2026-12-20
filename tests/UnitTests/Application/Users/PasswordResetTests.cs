using Bloom.Application.Contracts.Ports;
using Bloom.Application.Users;
using Bloom.Domain.Users;
using Bloom.Infrastructure.Auth;
using Bloom.Shared.Exceptions;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Users;

public sealed class PasswordResetTests : ApplicationTestBase
{
    private sealed class Clock : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = new(2026, 12, 11, 12, 0, 0, TimeSpan.Zero);
        public override DateTimeOffset GetUtcNow() => Now;
    }

    private sealed class Links(bool configured = true) : IAppLinks
    {
        public bool IsConfigured => configured;
        public string? ConnectedApps() => null;
        public string? YearInReview(int year) => null;
        public string? WeeklyReview() => null;
        public string? Unsubscribe(string token) => null;
        public string? Food() => null;
        public string? PasswordReset(string secret) => configured ? $"https://bloom.test/reset-password#{secret}" : null;
    }

    private sealed class Inbox : IPasswordResetInbox
    {
        public List<string> Emails { get; } = [];
        public void Enqueue(string email) => Emails.Add(email);
    }

    private const string Address = "user@example.com";
    private readonly Clock _clock = new();
    private readonly StubPasswordHasher _hasher = new();
    private readonly PasswordResetSecrets _secrets = new();
    private readonly InMemoryAttemptLimit _attempts;

    public PasswordResetTests() => _attempts = new InMemoryAttemptLimit(_clock);

    private async Task<User> SeedUser()
    {
        var user = User.Create(Address, "alice", _hasher.HashPassword("old-secret"), "Alice", "Smith", 72.5m, 180, 4, new DateOnly(1990, 1, 1));
        await UserRepository.Save(user);
        return user;
    }

    private CreatePasswordReset Creating() => new(UnitOfWork, _secrets, _clock);
    private async Task<string> Link() => (await Creating().Execute(new CreatePasswordResetInput(Address))).Secret;
    private async Task<bool> Usable(string secret) =>
        (await new CheckPasswordReset(UnitOfWork, _secrets, _clock).Execute(new CheckPasswordResetInput(secret))).Usable;
    private Task Reset(string secret, string password = "new-secret") =>
        new ResetPassword(UnitOfWork, _secrets, _hasher, _attempts, _clock, CreateLogger<ResetPassword>()).Execute(new ResetPasswordInput(secret, password));
    private Task<LoginUserOutput> Login(string password, string email = Address) =>
        new LoginUser(UnitOfWork, _hasher, new StubTokenIssuer(), _attempts, CreateLogger<LoginUser>()).Execute(new LoginUserInput(email, password));

    [Fact]
    public async Task A_link_sets_a_new_password_and_ends_older_sessions()
    {
        var user = await SeedUser();
        var oldStamp = SessionTicket.StampOf(user);
        var secret = await Link();

        Assert.True(await Usable(secret));
        await Reset(secret);

        await Login("new-secret");
        await Assert.ThrowsAsync<InvalidCredentialsException>(() => Login("old-secret"));
        var renew = new RenewSession(UnitOfWork, new StubTokenIssuer(), CreateLogger<RenewSession>());
        await Assert.ThrowsAsync<UnauthenticatedException>(() => renew.Execute(new RenewSessionInput(user.Id, oldStamp, true)));
    }

    [Fact]
    public async Task A_link_works_once()
    {
        await SeedUser();
        var secret = await Link();
        await Reset(secret);

        Assert.False(await Usable(secret));
        await Assert.ThrowsAsync<PasswordResetLinkInvalidException>(() => Reset(secret, "another-one"));
    }

    [Theory]
    [InlineData(59, true)]
    [InlineData(60, false)]
    public async Task A_link_lasts_an_hour(int minutes, bool usable)
    {
        await SeedUser();
        var secret = await Link();
        _clock.Now += TimeSpan.FromMinutes(minutes);

        Assert.Equal(usable, await Usable(secret));
        if (!usable) await Assert.ThrowsAsync<PasswordResetLinkInvalidException>(() => Reset(secret));
    }

    [Fact]
    public async Task A_newer_link_replaces_the_one_before()
    {
        await SeedUser();
        var first = await Link();
        var second = await Link();

        Assert.False(await Usable(first));
        Assert.True(await Usable(second));
    }

    [Fact]
    public async Task Changing_the_password_another_way_voids_the_link()
    {
        var user = await SeedUser();
        var secret = await Link();
        user.ChangePassword(_hasher.HashPassword("changed"));

        Assert.False(await Usable(secret));
        await Assert.ThrowsAsync<PasswordResetLinkInvalidException>(() => Reset(secret));
    }

    [Fact]
    public async Task A_made_up_link_is_refused()
    {
        await SeedUser();
        Assert.False(await Usable("nonsense"));
        await Assert.ThrowsAsync<PasswordResetLinkInvalidException>(() => Reset("nonsense"));
    }

    [Fact]
    public async Task Only_a_hash_of_the_secret_is_stored()
    {
        await SeedUser();
        var secret = await Link();
        Assert.DoesNotContain(secret, Assert.Single(PasswordResetRepository.All).SecretHash);
    }

    [Theory]
    [InlineData(Address, 1)]
    [InlineData("nobody@example.com", 0)]
    [InlineData("a@b", 0)]
    public async Task The_email_goes_only_to_an_address_with_an_account(string email, int sent)
    {
        await SeedUser();
        var sender = new FakeEmailSender();
        await new SendPasswordResetEmail(Creating(), sender, new Links()).Execute(new SendPasswordResetEmailInput(email));

        Assert.Equal(sent, sender.Sent.Count);
        if (sent > 0) Assert.Contains("https://bloom.test/reset-password#", sender.Sent[0].TextBody);
    }

    [Theory]
    [InlineData(Address)]
    [InlineData("nobody@example.com")]
    public async Task Asking_answers_the_same_with_and_without_an_account(string email)
    {
        await SeedUser();
        var inbox = new Inbox();
        var request = new RequestPasswordReset(new FakeEmailSender(), new Links(), inbox, _attempts);

        for (var i = 0; i < RequestPasswordReset.MaxRequests; i++)
            await request.Execute(new RequestPasswordResetInput(email));

        Assert.Equal(RequestPasswordReset.MaxRequests, inbox.Emails.Count);
        await Assert.ThrowsAsync<TooManyAttemptsException>(() => request.Execute(new RequestPasswordResetInput(email.ToUpperInvariant())));
    }

    [Theory]
    [InlineData(true, true, true)]
    [InlineData(false, true, false)]
    [InlineData(true, false, false)]
    public async Task By_email_needs_a_mail_server_and_an_address_to_link_to(bool mail, bool links, bool byEmail)
    {
        var sender = new FakeEmailSender(mail);
        var options = await new GetPasswordResetOptions(sender, new Links(links)).Execute(new GetPasswordResetOptionsInput());
        Assert.Equal(byEmail, options.ByEmail);

        var request = new RequestPasswordReset(sender, new Links(links), new Inbox(), _attempts);
        if (byEmail) await request.Execute(new RequestPasswordResetInput(Address));
        else await Assert.ThrowsAsync<EmailNotConfiguredException>(() => request.Execute(new RequestPasswordResetInput(Address)));
    }

    private async Task FailLogins(string email = Address)
    {
        for (var i = 0; i < LoginUser.MaxFailures; i++)
            await Assert.ThrowsAsync<InvalidCredentialsException>(() => Login("wrong", email));
    }

    [Fact]
    public async Task Too_many_wrong_passwords_make_an_account_wait()
    {
        await SeedUser();
        await FailLogins();

        var ex = await Assert.ThrowsAsync<TooManyAttemptsException>(() => Login("old-secret"));
        Assert.Equal(InMemoryAttemptLimit.Window, ex.RetryAfter);

        _clock.Now += InMemoryAttemptLimit.Window;
        await Login("old-secret");
    }

    [Fact]
    public async Task Another_account_is_not_affected_and_an_unknown_one_is_limited_too()
    {
        await SeedUser();
        await FailLogins("nobody@example.com");

        await Assert.ThrowsAsync<TooManyAttemptsException>(() => Login("wrong", "nobody@example.com"));
        await Login("old-secret");
    }

    [Fact]
    public async Task Signing_in_starts_the_count_again()
    {
        await SeedUser();
        await Assert.ThrowsAsync<InvalidCredentialsException>(() => Login("wrong"));
        await Login("old-secret");
        await FailLogins();
        await Assert.ThrowsAsync<TooManyAttemptsException>(() => Login("old-secret"));
    }

    [Fact]
    public async Task A_reset_lifts_the_wait()
    {
        await SeedUser();
        await FailLogins();
        await Reset(await Link());
        await Login("new-secret");
    }
}
