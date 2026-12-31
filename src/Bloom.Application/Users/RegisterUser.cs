using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Users;
using Bloom.Domain.Users.ValueObjects;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Users;

public sealed record RegisterUserInput(string Email, string Password);

public sealed record RegisterUserOutput(string Token);

/// <summary>Makes an account from an email address and a password; anything else is asked where it's needed.</summary>
public class RegisterUser(
    IUnitOfWork uow,
    IPasswordHasher passwordHasher,
    ITokenIssuer tokenIssuer,
    IRegistrationSettings registration,
    ILogger<RegisterUser> logger
) : IUseCase<RegisterUserInput, RegisterUserOutput>
{
    public async Task<RegisterUserOutput> Execute(RegisterUserInput input, CancellationToken ct = default)
    {
        // First, so a closed Bloom doesn't tell which addresses have an account.
        if (!registration.IsOpen) throw new RegistrationClosedException("Sign-up is closed on this Bloom.");

        logger.LogInformation("Registering user | Email: {Email}", input.Email);

        var userRepo = uow.Repo<IUserRepository>();
        var email = Email.Create(input.Email);

        if (await userRepo.ExistsByEmail(email))
            throw new UserAlreadyExistsException("An account with this email already exists.");

        var user = User.Register(email.Value, passwordHasher.HashPassword(input.Password));
        await userRepo.Save(user);
        await uow.Do(ct);

        var token = tokenIssuer.Issue(SessionTicket.For(user, persistent: true));

        logger.LogInformation("User registered | Id: {UserId}", user.Id);

        return new RegisterUserOutput(token);
    }
}
