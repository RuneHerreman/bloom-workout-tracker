using Bloom.Application.Contracts.Ports;

namespace Bloom.Application.Users;

public sealed record GetRegistrationOptionsInput;

/// <param name="Open">Whether new accounts can be made on this Bloom.</param>
public sealed record GetRegistrationOptionsOutput(bool Open);

public class GetRegistrationOptions(IRegistrationSettings registration)
    : IUseCase<GetRegistrationOptionsInput, GetRegistrationOptionsOutput>
{
    public Task<GetRegistrationOptionsOutput> Execute(GetRegistrationOptionsInput input, CancellationToken ct = default) =>
        Task.FromResult(new GetRegistrationOptionsOutput(registration.IsOpen));
}
