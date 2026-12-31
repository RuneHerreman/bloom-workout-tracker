namespace Bloom.Application.Contracts.Ports;

/// <summary>Whether whoever runs this Bloom lets new people make an account.</summary>
public interface IRegistrationSettings
{
    bool IsOpen { get; }
}
