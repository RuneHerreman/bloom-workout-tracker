namespace Bloom.Application.Contracts.Ports;

/// <summary>What an unsubscribe link stands for: the recap emails of one user, sent to one address.</summary>
public sealed record UnsubscribeRequest(Guid UserId, string Email);

/// <summary>Signs unsubscribe links, so only Bloom can make one and nothing has to be stored.</summary>
public interface IUnsubscribeTokens
{
    string Create(UnsubscribeRequest request);

    /// <summary>The request inside <paramref name="token"/>, or null when Bloom didn't sign it.</summary>
    UnsubscribeRequest? Read(string token);
}
