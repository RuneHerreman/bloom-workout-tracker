using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;

namespace Bloom.Application.Nutrition;

public sealed record SkipCheckInInput(Guid CheckInId);

public sealed record SkipCheckInOutput(CheckInData CheckIn);

/// <summary>Leaves your targets as they are this week (#111).</summary>
public class SkipCheckIn(IUnitOfWork uow, ICurrentUser currentUser, TimeProvider time) : IUseCase<SkipCheckInInput, SkipCheckInOutput>
{
    public async Task<SkipCheckInOutput> Execute(SkipCheckInInput input, CancellationToken ct = default)
    {
        var checkIn = await AnswerableCheckIn.Load(uow, currentUser, input.CheckInId, ct);
        checkIn.Skip(time.GetUtcNow().UtcDateTime);
        await uow.Repo<ICheckInRepository>().Save(checkIn);
        await uow.Do(ct);
        return new SkipCheckInOutput(checkIn.ToData());
    }
}
