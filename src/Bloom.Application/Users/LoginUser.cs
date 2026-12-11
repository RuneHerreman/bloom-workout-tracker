using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Users;
using Bloom.Domain.Users.ValueObjects;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Users;

public sealed record LoginUserInput(
    string Email,
    string Password
);

public sealed record LoginUserOutput(string Token, bool Persistent);

public class LoginUser(
    IUnitOfWork uow,
    IPasswordHasher passwordHasher,
    ITokenIssuer tokenIssuer,
    IAttemptLimit attempts,
    ILogger<LoginUser> logger
) : IUseCase<LoginUserInput, LoginUserOutput>
{
    /// <summary>Wrong passwords for one account before it has to wait, whatever address they come from.</summary>
    public const int MaxFailures = 10;

    public static string AttemptKey(Email email) => $"login:{email.Value}";

    public async Task<LoginUserOutput> Execute(LoginUserInput input, CancellationToken ct = default)
    {
        logger.LogInformation("Login attempt | Email: {Email}", input.Email);

        var userRepo = uow.Repo<IUserRepository>();
        var email = Email.Create(input.Email);

        // Also for addresses without an account, so being limited doesn't tell which ones exist.
        var key = AttemptKey(email);
        attempts.EnsureAllowed(key, MaxFailures);

        var maybeUser = await userRepo.ByEmail(email);

        if (!maybeUser.HasValue)
        {
            // Burn the same bcrypt cost as a real verify so response timing
            // doesn't reveal whether the email exists.
            passwordHasher.HashPassword(input.Password);
            attempts.Count(key);
            throw new InvalidCredentialsException("Invalid email or password.");
        }

        var user = maybeUser.Value;

        if (!passwordHasher.VerifyHashedPassword(user.HashedPassword.Value, input.Password))
        {
            attempts.Count(key);
            throw new InvalidCredentialsException("Invalid email or password.");
        }

        attempts.Clear(key);

        // Every login lasts JwtOptions.RememberMeDays of inactivity and survives a browser restart.
        var token = tokenIssuer.Issue(SessionTicket.For(user, persistent: true));

        logger.LogInformation("Login successful | Id: {UserId}", user.Id);

        return new LoginUserOutput(token, Persistent: true);
    }
}
