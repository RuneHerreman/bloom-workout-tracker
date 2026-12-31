using Bloom.Application.Contracts.Ports;
using Bloom.Infrastructure.Links;
using Microsoft.Extensions.Options;

namespace Bloom.Infrastructure.Auth;

public sealed class RegistrationSettings(IOptions<AppOptions> options) : IRegistrationSettings
{
    public bool IsOpen => options.Value.RegistrationOpen;
}
