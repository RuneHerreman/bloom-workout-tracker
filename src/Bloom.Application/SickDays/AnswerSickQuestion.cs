using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Users;

namespace Bloom.Application.SickDays;

/// <param name="Today">The client's date.</param>
public sealed record AnswerSickQuestionInput(DateOnly Today);

/// <summary>"Were you sick?" is answered, yes or no: these unusual nights don't ask again (#395).</summary>
public class AnswerSickQuestion(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<AnswerSickQuestionInput>
{
    public async Task Execute(AnswerSickQuestionInput input, CancellationToken ct = default)
    {
        var user = await uow.UserWithSickDays(currentUser);
        user.AnswerSickQuestion(input.Today);
        await uow.Repo<IUserRepository>().Save(user);
        await uow.Do(ct);
    }
}
