using Bloom.Application.Contracts.Ports;

namespace Bloom.Application.Users;

public sealed record GetPasswordResetOptionsInput;

/// <param name="ByEmail">Whether this Bloom can mail a reset link; otherwise whoever runs it has to make one.</param>
public sealed record GetPasswordResetOptionsOutput(bool ByEmail);

public class GetPasswordResetOptions(IEmailSender sender, IAppLinks links)
    : IUseCase<GetPasswordResetOptionsInput, GetPasswordResetOptionsOutput>
{
    public Task<GetPasswordResetOptionsOutput> Execute(GetPasswordResetOptionsInput input, CancellationToken ct = default) =>
        Task.FromResult(new GetPasswordResetOptionsOutput(sender.IsConfigured && links.IsConfigured));
}
