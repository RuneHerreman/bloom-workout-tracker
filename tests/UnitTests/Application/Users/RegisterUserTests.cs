using Bloom.Application.Users;
using Bloom.Domain.Users.ValueObjects;
using Bloom.Shared.Exceptions;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Users;

public sealed class RegisterUserTests : ApplicationTestBase
{
    private RegisterUser UseCase() => new(UnitOfWork, new StubPasswordHasher(), new StubTokenIssuer(), CreateLogger<RegisterUser>());

    [Fact]
    public async Task An_email_and_a_password_make_an_account_without_a_weigh_in()
    {
        var output = await UseCase().Execute(new RegisterUserInput("new@example.com", "long-enough"));

        Assert.NotEmpty(output.Token);
        var user = (await UserRepository.ByEmail(Email.Create("new@example.com"))).Value;
        Assert.Null(user.Weight);
        Assert.Empty(await BodyMeasurementRepository.ForUser(user.Id));
    }

    [Fact]
    public async Task An_email_that_is_taken_is_refused()
    {
        await UseCase().Execute(new RegisterUserInput("new@example.com", "long-enough"));

        await Assert.ThrowsAsync<UserAlreadyExistsException>(() => UseCase().Execute(new RegisterUserInput("new@example.com", "another-one")));
    }
}
