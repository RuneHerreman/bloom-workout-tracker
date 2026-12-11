namespace Bloom.Application.Contracts.Ports;

/// <summary>
/// Takes reset requests and handles them later, so the answer is as quick for an address without an account as for one
/// with: the response never tells which addresses are registered.
/// </summary>
public interface IPasswordResetInbox
{
    void Enqueue(string email);
}
