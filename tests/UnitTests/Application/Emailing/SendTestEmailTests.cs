using Bloom.Application.Emailing;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Emailing;

public sealed class SendTestEmailTests : ApplicationTestBase
{
    private async Task<User> SeedUser()
    {
        var user = User.Create("alice@example.com", "alice", "hashed:secret", "Alice", "Smith", 72.5m, 180, 4, new DateOnly(1990, 1, 1));
        await UserRepository.Save(user);
        return user;
    }

    [Fact]
    public async Task Sends_a_html_and_text_message_to_the_signed_in_users_address()
    {
        var user = await SeedUser();
        var sender = new FakeEmailSender();
        var useCase = new SendTestEmail(UnitOfWork, StubCurrentUser.With(user.Id), sender);

        var output = await useCase.Execute(new SendTestEmailInput());

        var message = Assert.Single(sender.Sent);
        Assert.Equal("alice@example.com", output.Recipient);
        Assert.Equal("alice@example.com", message.To);
        Assert.Contains("Alice", message.HtmlBody);
        Assert.Contains("Alice", message.TextBody);
        Assert.DoesNotContain("{{", message.HtmlBody + message.TextBody + message.Subject);
    }

    [Fact]
    public async Task Without_a_configured_mail_server_it_says_so_instead_of_failing_obscurely()
    {
        var user = await SeedUser();
        var sender = new FakeEmailSender(configured: false);
        var useCase = new SendTestEmail(UnitOfWork, StubCurrentUser.With(user.Id), sender);

        await Assert.ThrowsAsync<EmailNotConfiguredException>(() => useCase.Execute(new SendTestEmailInput()));
        Assert.Empty(sender.Sent);
    }

    [Fact]
    public async Task A_missing_user_is_not_found()
    {
        var useCase = new SendTestEmail(UnitOfWork, StubCurrentUser.With(EntityId.New<UserId>()), new FakeEmailSender());

        await Assert.ThrowsAsync<UserNotFoundException>(() => useCase.Execute(new SendTestEmailInput()));
    }
}
